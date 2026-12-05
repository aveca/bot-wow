/**
 * mock-d1.mjs — fausse base D1 en mémoire pour exécuter RÉELLEMENT le Worker
 * `worker/index.js` (importé tel quel depuis `main`) sans Cloudflare, sans D1
 * réelle, sans Stripe réel, sans Resend réel et sans paiement.
 *
 * Honnêteté du mock (règle d'or) :
 *  - toute requête SQL non reconnue provoque une erreur explicite ;
 *  - la contrainte UNIQUE de `webhook_events.id` est reproduite (migration
 *    0003 : `idx_webhook_events_id`), car c'est elle qui rend l'idempotence
 *    possible côté Worker ;
 *  - le test échoue donc bruyamment si le Worker exécute un chemin inattendu :
 *    il ne peut jamais "passer" en silence.
 *
 * Aucune donnée personnelle réelle n'est utilisée : les e-mails des fixtures
 * sont des adresses `.invalid`.
 */

/** Sépare une liste SQL sur les virgules de premier niveau (hors guillemets). */
function splitTopLevel(text) {
  const out = [];
  let current = '';
  let quoted = false;
  for (const ch of String(text)) {
    if (ch === "'") {
      quoted = !quoted;
      current += ch;
      continue;
    }
    if (ch === ',' && !quoted) {
      out.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/** LIKE SQL -> RegExp (échappement complet, `%` = joker). */
function likeToRegExp(pattern) {
  const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped.replace(/%/g, '[\\s\\S]*') + '$');
}

export function createMockD1({ label = 'mock-d1' } = {}) {
  const tables = {
    webhook_events: [],
    orders: [],
    licenses: [],
    deliveries: [],
    downloads: [],
    events: [],
    botwow_emails: [],
  };
  const calls = [];
  const sequences = { deliveries: 0, licenses: 0 };
  let lastRowId = 0;

  function boom(kind, sql) {
    throw new Error(`mock D1 (${label}) : ${kind} non pris en charge -> ${sql}`);
  }

  /** Valeur littérale SQL -> JS. */
  function literal(token) {
    const t = String(token).trim();
    if (t === '?') return { kind: 'param' };
    if (t.toUpperCase() === 'NULL') return { kind: 'value', value: null };
    if (/^'.*'$/.test(t)) return { kind: 'value', value: t.slice(1, -1).replace(/''/g, "'") };
    if (/^-?\d+(\.\d+)?$/.test(t)) return { kind: 'value', value: Number(t) };
    return { kind: 'value', value: t };
  }

  function parseInsert(sql) {
    const m = sql.match(/^INSERT(?: OR IGNORE)? INTO (\w+)\s*\(([^)]*)\)\s*VALUES\s*\((.*)\)$/i);
    if (!m) return null;
    return {
      table: m[1],
      columns: splitTopLevel(m[2]),
      tokens: splitTopLevel(m[3]).map(literal),
    };
  }

  function insert(sql, params) {
    const parsed = parseInsert(sql);
    if (!parsed) boom('INSERT', sql);
    const row = {};
    let index = 0;
    parsed.columns.forEach((column, position) => {
      const token = parsed.tokens[position];
      if (!token) boom('INSERT (colonne sans valeur)', sql);
      row[column] = token.kind === 'param' ? params[index++] : token.value;
    });
    if (index !== params.length) {
      boom(`INSERT (${index} paramètres consommés sur ${params.length})`, sql);
    }
    applyInsert(parsed.table, row, sql);
    return null;
  }

  function applyInsert(table, row, sql) {
    if (!tables[table]) boom('table inconnue', sql);
    if (table === 'webhook_events') {
      if (tables.webhook_events.some((r) => r.id === row.id)) {
        const err = new Error('UNIQUE constraint failed: webhook_events.id');
        err.code = 'SQLITE_CONSTRAINT';
        throw err;
      }
    }
    if (table === 'deliveries') {
      sequences.deliveries += 1;
      row.id = sequences.deliveries;
    }
    if (table === 'licenses') {
      sequences.licenses += 1;
      row.id = sequences.licenses;
      lastRowId = sequences.licenses;
    }
    tables[table].push(row);
    return null;
  }

  function update(sql, params) {
    const m = sql.match(/^UPDATE (\w+) SET (.*?) WHERE (.*)$/i);
    if (!m) boom('UPDATE', sql);
    const table = m[1];
    if (!tables[table]) boom('table inconnue', sql);
    const assignments = splitTopLevel(m[2]).map((part) => {
      const eq = part.indexOf('=');
      const column = part.slice(0, eq).trim();
      const token = literal(part.slice(eq + 1));
      return { column, token };
    });
    const conditions = splitTopLevel(m[3]).map((part) => {
      const eq = part.indexOf('=');
      const column = part.slice(0, eq).trim();
      const token = literal(part.slice(eq + 1));
      return { column, token };
    });
    const values = [...assignments, ...conditions];
    let index = 0;
    const resolved = values.map((item) => {
      item.value = item.token.kind === 'param' ? params[index++] : item.token.value;
      return item;
    });
    if (index !== params.length) {
      boom(`UPDATE (${index} paramètres consommés sur ${params.length})`, sql);
    }
    const setValues = resolved.slice(0, assignments.length);
    const where = resolved.slice(assignments.length);
    let changed = 0;
    for (const row of tables[table]) {
      const matches = where.every((condition) => {
        if (condition.value === null) return row[condition.column] === null || row[condition.column] === undefined;
        return String(row[condition.column]) === String(condition.value);
      });
      if (!matches) continue;
      for (const assignment of setValues) row[assignment.column] = assignment.value;
      changed += 1;
    }
    return changed;
  }

  function matchLike(value, pattern) {
    return likeToRegExp(pattern).test(String(value));
  }

  function select(sql, params) {
    const s = sql.replace(/\s+/g, ' ').trim();

    if (/^SELECT \* FROM orders WHERE id = \? OR \(provider = 'stripe' AND provider_id = \?\) LIMIT 1$/.test(s)) {
      return tables.orders.find((r) => r.id === params[0] || (r.provider === 'stripe' && r.provider_id === params[1])) || null;
    }
    if (/^SELECT id FROM orders WHERE provider = 'stripe' AND metadata LIKE \? LIMIT 1$/.test(s)) {
      return tables.orders.find((r) => r.provider === 'stripe' && matchLike(r.metadata, params[0])) || null;
    }
    if (/^SELECT l\.id, l\.key FROM licenses l JOIN orders o ON o\.id = l\.order_id WHERE o\.provider = 'stripe' AND o\.provider_id = \?/.test(s)) {
      const order = tables.orders.find((r) => r.provider === 'stripe' && r.provider_id === params[0]);
      if (!order) return null;
      const license = tables.licenses.find((l) => String(l.order_id) === String(order.id));
      return license ? { id: license.id, key: license.key } : null;
    }
    if (/^SELECT id FROM deliveries WHERE kind = 'delivery' AND status = 'sent' AND body LIKE \? LIMIT 1$/.test(s)) {
      return tables.deliveries.find((r) => r.kind === 'delivery' && r.status === 'sent' && matchLike(r.body, params[0])) || null;
    }
    if (/^SELECT id FROM deliveries WHERE kind = 'delivery' AND body LIKE \? ORDER BY id DESC LIMIT 1$/.test(s)) {
      const found = tables.deliveries.filter((r) => r.kind === 'delivery' && matchLike(r.body, params[0]));
      return found.length ? { id: found[found.length - 1].id } : null;
    }
    if (/^SELECT token FROM downloads WHERE license_id = \? LIMIT 1$/.test(s)) {
      const found = tables.downloads.find((d) => String(d.license_id) === String(params[0]));
      return found ? { token: found.token } : null;
    }
    if (/^SELECT status FROM licenses WHERE key = \? LIMIT 1$/.test(s)) {
      const found = tables.licenses.find((l) => l.key === params[0]);
      return found ? { status: found.status } : null;
    }
    if (/^SELECT id, status FROM botwow_emails/.test(s)) {
      return tables.botwow_emails.find((r) => r.id === params[0]) || null;
    }
    if (/^SELECT \* FROM botwow_emails WHERE email = \? LIMIT 1$/.test(s)) {
      return tables.botwow_emails.find((r) => r.email === params[0]) || null;
    }
    boom('SELECT', sql);
  }

  function exec(sql, params) {
    const normalized = String(sql).replace(/\s+/g, ' ').trim();
    calls.push({ sql: normalized, params });
    if (/^SELECT/i.test(normalized)) return select(normalized, params);
    if (/^INSERT/i.test(normalized)) return insert(normalized, params);
    if (/^UPDATE/i.test(normalized)) return update(normalized, params);
    boom('requête', sql);
  }

  function prepare(sqlRaw) {
    let params = [];
    const statement = {
      bind(...args) {
        params = args;
        return statement;
      },
      async first() {
        const row = exec(sqlRaw, params);
        return row ? { ...row } : null;
      },
      async all() {
        const row = exec(sqlRaw, params);
        return { results: row ? [row] : [] };
      },
      async run() {
        exec(sqlRaw, params);
        return { success: true, meta: { changes: 1, last_row_id: lastRowId } };
      },
    };
    return statement;
  }

  return {
    label,
    tables,
    calls,
    prepare,
    async batch(statements) {
      const results = [];
      for (const statement of statements) {
        results.push(await statement.run());
      }
      return results;
    },
    /** Lignes d'une table (pour les assertions). */
    rows(table) {
      return tables[table] || [];
    },
    /** SQL exécutées, pour tracer le chemin réellement pris. */
    sqlSeen() {
      return calls.map((c) => c.sql);
    },
  };
}

export function createMockKv({ label = 'mock-kv' } = {}) {
  const store = new Map();
  return {
    label,
    calls: [],
    async get(key) {
      this.calls.push({ op: 'get', key });
      const value = store.get(key);
      return value === undefined ? null : JSON.parse(JSON.stringify(value));
    },
    async put(key, value) {
      this.calls.push({ op: 'put', key });
      store.set(key, JSON.parse(JSON.stringify(value)));
    },
  };
}