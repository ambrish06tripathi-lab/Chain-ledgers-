import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';

export const supabaseAdmin = config.supabase.ready
  ? createClient(config.supabase.url, config.supabase.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  : null;

export const supabasePublic = config.supabase.ready
  ? createClient(config.supabase.url, config.supabase.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    })
  : null;

export async function resolveUserRole(user) {
  if (!user) return 'user';
  const email = (user.email || '').toLowerCase();
  if (config.adminEmails.includes(email)) {
    return 'platform_admin';
  }
  if (supabaseAdmin) {
    try {
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      if (data?.role) return data.role;
    } catch {
      // Fallback safely if profile table is not yet migrated
    }
  }
  return user.app_metadata?.role || 'user';
}

export async function requireUser(req, res, next) {
  if (!config.supabase.ready) {
    return res.status(503).json({
      error: 'Authentication and cloud database are not configured yet. Set SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY on the server.',
      code: 'SUPABASE_NOT_CONFIGURED'
    });
  }
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Sign in to obtain a session token.' });
  }
  try {
    const { data, error } = await supabasePublic.auth.getUser(token);
    if (error || !data?.user) {
      return res.status(401).json({ error: 'Invalid or expired login session.' });
    }
    req.user = data.user;
    req.userRole = await resolveUserRole(data.user);
    next();
  } catch {
    return res.status(401).json({ error: 'Could not verify authentication session.' });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.userRole)) {
      return res.status(403).json({
        error: 'You do not have permission to perform this action.',
        requiredRoles: allowedRoles
      });
    }
    next();
  };
}

export async function writeAuditLog({ userId = null, action, entityType = '', entityId = '', metadata = {} }) {
  if (!supabaseAdmin) return;
  try {
    await supabaseAdmin.from('audit_logs').insert({
      user_id: userId,
      action: String(action || '').slice(0, 120),
      entity_type: String(entityType || '').slice(0, 80),
      entity_id: String(entityId || '').slice(0, 120),
      metadata
    });
  } catch {
    // Non-blocking audit logging
  }
}
