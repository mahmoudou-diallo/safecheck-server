/* SafeCheck QHSE Server — SQLite Database */
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, 'data', 'safecheck.db');
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    init();
  }
  return db;
}

function init() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT, username TEXT, photo_url TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('accident','presque-accident','danger','pollution')),
      severity INTEGER NOT NULL CHECK(severity BETWEEN 1 AND 5),
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      photo_data TEXT,
      status TEXT DEFAULT 'open' CHECK(status IN ('open','investigating','resolved','closed')),
      created_at TEXT DEFAULT (datetime('now')),
      resolved_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS checklists (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      items_total INTEGER DEFAULT 10,
      items_checked INTEGER DEFAULT 0,
      signature_data TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS checklist_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      checklist_id TEXT NOT NULL,
      item_index INTEGER NOT NULL,
      item_text TEXT NOT NULL,
      checked INTEGER DEFAULT 0,
      FOREIGN KEY (checklist_id) REFERENCES checklists(id)
    );
    CREATE TABLE IF NOT EXISTS quiz_results (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      score INTEGER NOT NULL CHECK(score BETWEEN 0 AND 5),
      total INTEGER DEFAULT 5,
      badge_earned INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS corrective_actions (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      title TEXT NOT NULL,
      description TEXT,
      priority TEXT DEFAULT 'medium' CHECK(priority IN ('low','medium','high','critical')),
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','in_progress','resolved','closed')),
      created_at TEXT DEFAULT (datetime('now')),
      resolved_at TEXT,
      FOREIGN KEY (incident_id) REFERENCES incidents(id)
    );
    CREATE INDEX IF NOT EXISTS idx_incidents_user ON incidents(user_id);
    CREATE INDEX IF NOT EXISTS idx_incidents_date ON incidents(created_at);
  `);
}

function upsertUser(user) {
  const d = getDb();
  d.prepare(`INSERT INTO users (id,first_name,last_name,username,photo_url) VALUES (@id,@first_name,@last_name,@username,@photo_url) ON CONFLICT(id) DO UPDATE SET first_name=COALESCE(@first_name,first_name),last_name=COALESCE(@last_name,last_name),username=COALESCE(@username,username),photo_url=COALESCE(@photo_url,photo_url)`).run(user);
  return d.prepare('SELECT * FROM users WHERE id=?').get(user.id);
}

function createIncident(data) {
  const d = getDb(), id = require('uuid').v4();
  // Ensure user exists
  try { d.prepare('INSERT OR IGNORE INTO users (id,first_name) VALUES (?,?)').run(data.user_id||0,'Demo'); } catch(_) {}
  d.prepare('INSERT INTO incidents (id,user_id,type,severity,description,location,photo_data) VALUES (?,?,?,?,?,?,?)').run(id,data.user_id||0,data.type,data.severity,data.description,data.location,data.photo_data||null);
  if (data.severity >= 3) {
    const aid = require('uuid').v4();
    d.prepare('INSERT INTO corrective_actions (id,incident_id,title,description,priority,status) VALUES (?,?,?,?,?,?)').run(aid,id,`Action — ${data.type}`,data.description,data.severity>=4?'critical':'high','pending');
  }
  return d.prepare('SELECT * FROM incidents WHERE id=?').get(id);
}

function getIncidents(filters={}) {
  let sql = 'SELECT * FROM incidents WHERE 1=1'; const p = [];
  if (filters.user_id) { sql += ' AND user_id=?'; p.push(filters.user_id); }
  if (filters.status) { sql += ' AND status=?'; p.push(filters.status); }
  if (filters.type) { sql += ' AND type=?'; p.push(filters.type); }
  if (filters.limit) { sql += ' LIMIT ?'; p.push(filters.limit); }
  sql += ' ORDER BY created_at DESC';
  return getDb().prepare(sql).all(...p);
}

function updateIncidentStatus(id, status) {
  const d = getDb();
  const r = (status==='resolved'||status==='closed') ? new Date().toISOString() : null;
  d.prepare('UPDATE incidents SET status=?, resolved_at=COALESCE(?,resolved_at) WHERE id=?').run(status,r,id);
  return d.prepare('SELECT * FROM incidents WHERE id=?').get(id);
}

function createChecklist(data) {
  const d = getDb(), id = require('uuid').v4();
  const checked = data.items ? data.items.filter(Boolean).length : 0;
  try { d.prepare('INSERT OR IGNORE INTO users (id,first_name) VALUES (?,?)').run(data.user_id||0,'Demo'); } catch(_) {}
  d.prepare('INSERT INTO checklists (id,user_id,items_total,items_checked,signature_data) VALUES (?,?,10,?,?)').run(id,data.user_id||0,checked,data.signature_data||null);
  const items = ['EPI portes (casque, gants, chaussures)','Zone de travail securisee et balisee','Outils verifies en bon etat',"Voies d'evacuation degagees",'Extincteurs presents et operationnels','Produits chimiques etiquetes correctement','Permis de travail obtenu si necessaire','Communication equipe etablie','Conditions meteo verifiees (exterieur)','Trousse de premiers secours complete'];
  const ins = d.prepare('INSERT INTO checklist_items (checklist_id,item_index,item_text,checked) VALUES (?,?,?,?)');
  for (let i=0;i<10;i++) ins.run(id,i,items[i],data.items?data.items[i]?1:0:0);
  return d.prepare('SELECT * FROM checklists WHERE id=?').get(id);
}

function getChecklists(userId, limit=20) {
  return getDb().prepare('SELECT * FROM checklists WHERE user_id=? ORDER BY created_at DESC LIMIT ?').all(userId,limit);
}

function createQuizResult(data) {
  const d = getDb(), id = require('uuid').v4(), badge = data.score>=4?1:0;
  try { d.prepare('INSERT OR IGNORE INTO users (id,first_name) VALUES (?,?)').run(data.user_id||0,'Demo'); } catch(_) {}
  d.prepare('INSERT INTO quiz_results (id,user_id,score,total,badge_earned) VALUES (?,?,?,5,?)').run(id,data.user_id||0,data.score,badge);
  return d.prepare('SELECT * FROM quiz_results WHERE id=?').get(id);
}

function getQuizResults(userId) {
  return getDb().prepare('SELECT * FROM quiz_results WHERE user_id=? ORDER BY created_at DESC').all(userId);
}

function getDashboard(userId) {
  const d = getDb();
  const ms = new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString();
  return {
    incidentsThisMonth: d.prepare("SELECT COUNT(*) as c FROM incidents WHERE user_id=? AND created_at>=?").get(userId,ms).c,
    totalChecklists: d.prepare("SELECT COUNT(*) as c FROM checklists WHERE user_id=?").get(userId).c,
    activeActions: d.prepare("SELECT COUNT(*) as c FROM corrective_actions WHERE status IN ('pending','in_progress')").get().c,
    totalTrainings: d.prepare("SELECT COUNT(*) as c FROM quiz_results WHERE user_id=?").get(userId).c,
    bestQuiz: d.prepare("SELECT MAX(score) as b FROM quiz_results WHERE user_id=?").get(userId).b||0,
    badges: d.prepare("SELECT COUNT(*) as c FROM quiz_results WHERE user_id=? AND badge_earned=1").get(userId).c||0,
    recentIncidents: d.prepare("SELECT * FROM incidents WHERE user_id=? ORDER BY created_at DESC LIMIT 5").all(userId)
  };
}

function getActions(filters={}) {
  let sql = 'SELECT ca.*, i.type as inc_type, i.severity FROM corrective_actions ca LEFT JOIN incidents i ON ca.incident_id=i.id WHERE 1=1'; const p=[];
  if (filters.user_id) { sql += ' AND i.user_id=?'; p.push(filters.user_id); }
  if (filters.status) { sql += ' AND ca.status=?'; p.push(filters.status); }
  sql += ' ORDER BY ca.created_at DESC';
  if (filters.limit) { sql += ' LIMIT ?'; p.push(filters.limit); }
  return getDb().prepare(sql).all(...p);
}

function updateActionStatus(id, status) {
  const d = getDb(), r = (status==='resolved'||status==='closed') ? new Date().toISOString() : null;
  d.prepare('UPDATE corrective_actions SET status=?, resolved_at=COALESCE(?,resolved_at) WHERE id=?').run(status,r,id);
  return d.prepare('SELECT * FROM corrective_actions WHERE id=?').get(id);
}

module.exports = { upsertUser, createIncident, getIncidents, updateIncidentStatus, createChecklist, getChecklists, createQuizResult, getQuizResults, getDashboard, getActions, updateActionStatus };
