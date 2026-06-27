/* SafeCheck QHSE Server v2 — API REST locale */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 4000;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

// Dossier de sauvegarde des fichiers JSON
const EXPORT_DIR = path.join(__dirname, 'exports');
if (!fs.existsSync(EXPORT_DIR)) fs.mkdirSync(EXPORT_DIR, { recursive: true });

/* ─── Middleware ─── */
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const limiter = rateLimit({ windowMs: 60000, max: 200, standardHeaders: true, legacyHeaders: false });
app.use('/api/', limiter);

/* ─── Email transporter (Gmail SMTP) ─── */
function getTransporter() {
  const user = process.env.GMAIL_USER || 'daillohamoud@gmail.com';
  const pass = process.env.GMAIL_APP_PASSWORD || 'gcahkursyswrkhca';
  if (!user || !pass) return null;
  return nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 587, secure: false,
    auth: { user, pass }
  });
}

/* ─── Auth ─── */
app.use('/api/', (req, res, next) => {
  const initData = req.headers['x-telegram-init-data'] || req.query.initData;
  if (!initData) { req.user = { id: 0, first_name: 'Demo' }; return next(); }
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash'); params.delete('hash');
    const checkStr = Array.from(params.entries()).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n');
    const secret = crypto.createHmac('sha256','WebAppData').update(BOT_TOKEN||'').digest();
    const comp = crypto.createHmac('sha256',secret).update(checkStr).digest('hex');
    if (comp !== hash) return res.status(401).json({ error: 'Auth invalide' });
    const userStr = params.get('user');
    if (userStr) {
      const u = JSON.parse(decodeURIComponent(userStr));
      req.user = db.upsertUser({ id: u.id, first_name: u.first_name||'User', last_name: u.last_name||null, username: u.username||null, photo_url: u.photo_url||null });
    } else req.user = { id: 0, first_name: 'Inconnu' };
    next();
  } catch(e) { req.user = { id: 0, first_name: 'Demo' }; next(); }
});

/* ═══ UTILS ═══ */

// Sauvegarde fichier JSON
function saveIncidentToFile(incident) {
  const date = new Date().toISOString().split('T')[0];
  const fileName = `incident-${incident.id.slice(0,8)}-${date}.json`;
  const filePath = path.join(EXPORT_DIR, fileName);
  fs.writeFileSync(filePath, JSON.stringify(incident, null, 2), 'utf-8');
  return filePath;
}

// Envoi email notification
async function sendIncidentEmail(incident, recipientEmail) {
  try {
    const transporter = getTransporter();
    if (!transporter) return { success: false, reason: 'SMTP non configuré' };

    const typeLabels = { accident:'Accident', 'presque-accident':'Presqu accident', danger:'Danger imminent', pollution:'Pollution' };
    const sevLabels = { 1:'Mineur', 2:'Modéré', 3:'Sérieux', 4:'Grave', 5:'Critique' };
    const to = recipientEmail || process.env.NOTIFY_EMAIL || 'daillohamoud@gmail.com';

    const html = `
      <div style="font-family: 'Inter', sans-serif; max-width: 600px; margin: 0 auto; background: #0a1428; color: #f1f5f9; border-radius: 12px; overflow: hidden; border: 1px solid rgba(255,255,255,0.1);">
        <div style="background: #22c55e; padding: 20px 24px;">
          <h1 style="margin: 0; font-size: 20px; color: #020617;">SafeCheck QHSE — Nouvel incident</h1>
        </div>
        <div style="padding: 24px;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr><td style="padding: 8px 0; color: #64748b; font-size: 12px; text-transform: uppercase;">Type</td><td style="padding: 8px 0; color: #f1f5f9; font-weight: 600;">${typeLabels[incident.type]||incident.type}</td></tr>
            <tr><td style="padding: 8px 0; color: #64748b; font-size: 12px; text-transform: uppercase;">Gravité</td><td style="padding: 8px 0;"><span style="background: ${incident.severity>=4?'#ef4444':incident.severity>=3?'#f59e0b':'#22c55e'}; color: ${incident.severity>=4?'#fff':'#020617'}; padding: 2px 10px; border-radius: 4px; font-size: 13px; font-weight: 600;">${incident.severity}/5 — ${sevLabels[incident.severity]}</span></td></tr>
            <tr><td style="padding: 8px 0; color: #64748b; font-size: 12px; text-transform: uppercase;">Lieu</td><td style="padding: 8px 0; color: #f1f5f9;">${incident.location}</td></tr>
            <tr><td style="padding: 8px 0; color: #64748b; font-size: 12px; text-transform: uppercase;">Signalé par</td><td style="padding: 8px 0; color: #f1f5f9;">${incident.user||'Agent'}</td></tr>
            <tr><td style="padding: 8px 0; color: #64748b; font-size: 12px; text-transform: uppercase;">Date</td><td style="padding: 8px 0; color: #f1f5f9;">${new Date(incident.created_at||incident.date).toLocaleString('fr-FR')}</td></tr>
          </table>
          <div style="margin-top: 16px; padding: 16px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.08);">
            <p style="margin: 0 0 8px; color: #64748b; font-size: 12px; text-transform: uppercase;">Description</p>
            <p style="margin: 0; color: #94a3b8; line-height: 1.6;">${incident.description}</p>
          </div>
          <p style="margin-top: 24px; font-size: 12px; color: #475569; text-align: center;">SafeCheck QHSE — Automatisation documentaire HSE</p>
        </div>
      </div>
    `;

    await transporter.sendMail({
      from: `"SafeCheck QHSE" <${process.env.GMAIL_USER || 'daillohamoud@gmail.com'}>`,
      to,
      subject: `[QHSE] Incident ${typeLabels[incident.type]||incident.type} — ${incident.location}`,
      html
    });
    return { success: true };
  } catch(e) {
    console.error('[Email Error]', e.message);
    return { success: false, error: e.message };
  }
}

/* ═══ ROUTES ═══ */

// Dashboard
app.get('/api/dashboard', (req, res) => {
  try {
    const stats = db.getDashboard(req.user.id);
    const actions = db.getActions({ user_id: req.user.id, limit: 10 });
    res.json({ ...stats, actions });
  } catch(e) { console.error(e); res.status(500).json({ error: 'Erreur serveur' }); }
});

// Incidents
app.get('/api/incidents', (req, res) => {
  try {
    const f = { user_id: req.user.id };
    if (req.query.status) f.status = req.query.status;
    if (req.query.type) f.type = req.query.type;
    if (req.query.limit) f.limit = parseInt(req.query.limit);
    res.json(db.getIncidents(f));
  } catch(e) { res.status(500).json({ error: 'Erreur' }); }
});

app.post('/api/incidents', async (req, res) => {
  try {
    const { type, severity, description, location, photo_data, user, send_email, save_file, recipient_email } = req.body;
    const valid = ['accident','presque-accident','danger','pollution'];
    if (!type || !valid.includes(type)) return res.status(400).json({ error: 'Type invalide' });
    const sev = parseInt(severity);
    if (!sev || sev<1 || sev>5) return res.status(400).json({ error: 'Gravité 1-5' });
    if (!description || description.length<5) return res.status(400).json({ error: 'Description trop courte' });
    if (!location) return res.status(400).json({ error: 'Lieu requis' });

    // 1. Save to SQLite
    const inc = db.createIncident({
      user_id: req.user.id, type, severity: sev,
      description, location, photo_data: photo_data||null
    });

    // Add user name for email
    inc.user = user || req.user.first_name;

    // 2. Save JSON file
    let filePath = null;
    if (save_file !== false) {
      try { filePath = saveIncidentToFile(inc); } catch(e) { console.error('[File Save Error]', e.message); }
    }

    // 3. Send email
    let emailResult = { success: false, reason: 'Non demandé' };
    if (send_email) {
      emailResult = await sendIncidentEmail(inc, recipient_email);
    }

    res.status(201).json({
      ...inc,
      saved_to: { database: true, file: filePath, email: emailResult },
      recipient_to: recipient_email || null
    });
  } catch(e) { console.error(e); res.status(500).json({ error: 'Erreur' }); }
});

app.put('/api/incidents/:id/status', (req, res) => {
  try {
    const { status } = req.body;
    if (!['open','investigating','resolved','closed'].includes(status)) return res.status(400).json({ error: 'Statut invalide' });
    const inc = db.updateIncidentStatus(req.params.id, status);
    if (!inc) return res.status(404).json({ error: 'Inconnu' });
    res.json(inc);
  } catch(e) { res.status(500).json({ error: 'Erreur' }); }
});

// Checklists
app.get('/api/checklists', (req, res) => {
  try { res.json(db.getChecklists(req.user.id, parseInt(req.query.limit)||20)); }
  catch(e) { res.status(500).json({ error: 'Erreur' }); }
});

app.post('/api/checklists', (req, res) => {
  try {
    const { items, signature_data } = req.body;
    if (!items || !Array.isArray(items) || items.length!==10) return res.status(400).json({ error: '10 items requis' });
    const cl = db.createChecklist({ user_id: req.user.id, items, signature_data: signature_data||null });
    res.status(201).json(cl);
  } catch(e) { res.status(500).json({ error: 'Erreur' }); }
});

// Quiz
app.get('/api/quiz/results', (req, res) => {
  try { res.json(db.getQuizResults(req.user.id)); }
  catch(e) { res.status(500).json({ error: 'Erreur' }); }
});

app.post('/api/quiz/results', (req, res) => {
  try {
    const s = parseInt(req.body.score);
    if (isNaN(s) || s<0 || s>5) return res.status(400).json({ error: 'Score 0-5' });
    res.status(201).json(db.createQuizResult({ user_id: req.user.id, score: s }));
  } catch(e) { res.status(500).json({ error: 'Erreur' }); }
});

// Actions
app.get('/api/actions', (req, res) => {
  try {
    const f = { user_id: req.user.id };
    if (req.query.status) f.status = req.query.status;
    if (req.query.limit) f.limit = parseInt(req.query.limit);
    res.json(db.getActions(f));
  } catch(e) { res.status(500).json({ error: 'Erreur' }); }
});

app.put('/api/actions/:id/status', (req, res) => {
  try {
    const { status } = req.body;
    if (!['pending','in_progress','resolved','closed'].includes(status)) return res.status(400).json({ error: 'Statut invalide' });
    const act = db.updateActionStatus(req.params.id, status);
    if (!act) return res.status(404).json({ error: 'Inconnue' });
    res.json(act);
  } catch(e) { res.status(500).json({ error: 'Erreur' }); }
});

// Notify Telegram
app.post('/api/notify', async (req, res) => {
  try {
    const { message } = req.body;
    if (!message) return res.status(400).json({ error: 'Message requis' });
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.ADMIN_CHAT_ID;
    if (!token || !chatId) return res.json({ success: false, reason: 'Bot non configuré' });
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: `🛡️ SafeCheck QHSE\n\n${message}`, parse_mode: 'Markdown' })
    });
    res.json({ success: r.ok });
  } catch(e) { res.status(500).json({ error: 'Erreur notification' }); }
});

// Health
app.get('/api/health', (req, res) => res.json({ status:'ok', version:'2.0.0', time:new Date().toISOString() }));

/* ─── Start ─── */
console.log(`
  ╔══════════════════════════════════╗
  ║   SafeCheck QHSE Server v2       ║
  ║   http://localhost:${PORT}          ║
  ║   Export dir: ${EXPORT_DIR} ║
  ╚══════════════════════════════════╝
`);
app.listen(PORT);
