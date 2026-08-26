import pg from "pg";
import { randomUUID } from "node:crypto";

const { Pool } = pg;

const CATEGORIES = new Set([
  "damaged_item",
  "refund_request",
  "wismo",
  "missing_item",
  "general_inquiry",
  "other",
]);

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function normalizeOrderNumber(raw) {
  return raw.trim().replace(/^#/, "").replace(/\s+/g, "");
}

async function resolveOrderId(pool, orderNumber, customerEmail) {
  if (!orderNumber) return null;
  const normalized = normalizeOrderNumber(orderNumber);
  if (!normalized) return null;

  const { rows } = await pool.query(
    `SELECT id, email
     FROM orders_cache
     WHERE order_name = $1
        OR order_name = $2
        OR order_name = $3
     LIMIT 10`,
    [`#${normalized}`, normalized, orderNumber.trim()],
  );

  if (rows.length === 0) return null;
  const email = customerEmail.toLowerCase();
  const emailMatch = rows.find((row) => row.email.toLowerCase() === email);
  return (emailMatch ?? rows[0]).id;
}

async function createTicket(pool, payload) {
  const customerName =
    typeof payload.name === "string" ? payload.name.trim() : "";
  const customerEmail =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const subject = typeof payload.body === "string" ? payload.body.trim() : "";
  const orderNumber =
    typeof payload.orderNumber === "string" ? payload.orderNumber.trim() : "";
  const category = typeof payload.category === "string" ? payload.category : "";
  const fields = {};

  if (!customerName) fields.customerName = "Enter your name.";
  if (!customerEmail) fields.customerEmail = "Enter your email.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
    fields.customerEmail = "That email doesn't look right.";
  }
  if (!CATEGORIES.has(category)) fields.category = "Pick a category.";
  if (!subject) fields.subject = "Tell us what happened.";

  if (Object.keys(fields).length > 0) {
    return {
      ok: false,
      status: 400,
      body: { error: "Check the highlighted fields.", fields },
    };
  }

  const orderId = await resolveOrderId(pool, orderNumber || null, customerEmail);
  const storedSubject =
    orderNumber && !orderId
      ? `${subject}\n\nOrder number: ${orderNumber}`
      : subject;

  const { rows } = await pool.query(
    `INSERT INTO tickets (
       gmail_thread_id,
       customer_email,
       customer_name,
       subject,
       category,
       order_id,
       opened_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     RETURNING id`,
    [
      `web-form-${randomUUID()}`,
      customerEmail,
      customerName,
      storedSubject,
      category,
      orderId,
    ],
  );

  const ticket = rows[0];
  return {
    ok: true,
    status: 200,
    body: {
      ok: true,
      ticketId: ticket.id,
      ticketNumber: `NOOLY-CX-${ticket.id.slice(0, 5)}`,
    },
  };
}

export function ticketsApiPlugin(databaseUrl) {
  const pool = databaseUrl
    ? new Pool({ connectionString: databaseUrl, max: 5 })
    : null;

  if (pool) {
    pool.on("error", (err) => {
      console.error("Unexpected Postgres error", err);
    });
  }

  return {
    name: "tickets-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split("?")[0];
        if (url !== "/api/tickets") return next();

        if (req.method === "OPTIONS") {
          res.statusCode = 204;
          res.end();
          return;
        }

        if (req.method !== "POST") {
          json(res, 405, { error: "Method not allowed" });
          return;
        }

        if (!pool) {
          json(res, 500, { error: "DATABASE_URL is not set." });
          return;
        }

        let payload;
        try {
          payload = await readJson(req);
        } catch {
          json(res, 400, {
            error: "Send JSON with name, email, category, and body.",
          });
          return;
        }

        try {
          const result = await createTicket(pool, payload);
          json(res, result.status, result.body);
        } catch (error) {
          console.error("[tickets-api]", error);
          json(res, 500, { error: "Could not send ticket. Try again." });
        }
      });
    },
  };
}
