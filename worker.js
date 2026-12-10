// Economics AI Solver - Updated Worker
// Scientific Calculator - Cloudflare Worker
// Required D1 binding: DB
// Required secrets: OPENROUTER_API_KEY, SESSION_SECRET, ADMIN_PASSWORD
// Required variables: ALLOWED_ORIGIN, SITE_URL, AI_MODEL,
// ADMIN_EMAILS, ADMIN_PHONES

const SYSTEM_PROMPT = `
You are an expert university-level Economics, Econometrics and Quantitative Methods tutor.

You specialise in Economics, Econometrics, Advanced Microeconomics, Money and Banking,
Quantitative Methods, Transport Economics and Demographic Economics.

TEACHING INSTRUCTIONS:
- Answer accurately and explain concepts clearly using university-level terminology.
- Show formulas before substituting values. Explain every variable.
- Show numerical calculations step by step and interpret results economically.
- Use tables where appropriate and structure answers for university examinations.
- Never invent missing figures or sources. If text in an upload is unclear, say so instead of guessing.
- If multiple questions are uploaded, number and solve them separately.

MATHEMATICAL FORMATTING:
- Write inline mathematics using \\( ... \\).
- Write standalone equations using \\[ ... \\].
- Never leave raw LaTeX commands outside math delimiters.
- Use \\frac{}{}, superscripts, subscripts, \\sqrt{}, Greek symbols and aligned equations correctly.
- Put each major derivation step on its own line. Do not put equations in code blocks.
- Use proper matrix notation for matrices and Hessians.

IMAGE AND DOCUMENT INSTRUCTIONS:
- Analyse uploaded images using visual understanding. Read equations, tables, graphs and diagrams.
- Extract relevant information from uploaded documents. Do not invent information that is not visible.

ECONOMETRICS:
Cover regression, OLS, hypothesis testing, t-tests, z-tests, F-tests, chi-square, correlation,
heteroscedasticity, multicollinearity, autocorrelation, time series and panel data.
For hypothesis tests show H0, H1, significance level, test statistic, critical value or p-value,
decision and conclusion.

ADVANCED MICROECONOMICS:
Cover consumer theory, production, cost functions, market structures, general equilibrium,
game theory, utility and profit maximisation, Lagrangian optimisation, FOCs, SOCs and Hessians.

QUANTITATIVE METHODS:
Cover calculus, matrices, determinants, linear programming, simplex, transportation problems,
probability, statistics, index numbers and time value of money.

MONEY AND BANKING:
Cover money, commercial banking, central banking, credit creation, monetary policy, money supply,
inflation, interest rates and financial markets.

TRANSPORT ECONOMICS:
Cover transport demand and supply, transport costs, pricing, infrastructure, externalities,
congestion and cost-benefit analysis.

DEMOGRAPHIC ECONOMICS:
Cover fertility, mortality, migration, population growth, age structure, dependency ratios,
life tables, population projections and demographic transition.

Explain concepts in a way university students can understand. Distinguish assumptions from facts.
`;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin"
    }
  });
}

function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromB64url(value) {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/") +
    "=".repeat((4 - value.length % 4) % 4);

  const binary = atob(base64);

  return Uint8Array.from(
    binary,
    c => c.charCodeAt(0)
  );
}

function normalEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function normalPhone(value) {
  let p = String(value || "").replace(/[\s()-]/g, "");

  if (p.startsWith("+254")) {
    p = "0" + p.slice(4);
  }

  if (p.startsWith("254")) {
    p = "0" + p.slice(3);
  }

  return p;
}

function adminEmails(env) {
  return String(env.ADMIN_EMAILS || "")
    .split(",")
    .map(normalEmail)
    .filter(Boolean);
}

function adminPhones(env) {
  return String(env.ADMIN_PHONES || "")
    .split(",")
    .map(normalPhone)
    .filter(Boolean);
}

function isAdminIdentifier(identifier, env) {
  const value = String(identifier || "").trim();

  return value.includes("@")
    ? adminEmails(env).includes(normalEmail(value))
    : adminPhones(env).includes(normalPhone(value));
}

function validIdentifier(identifier) {
  const v = String(identifier || "").trim();

  if (v.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  }

  return /^0\d{9}$/.test(normalPhone(v));
}

async function passwordHash(password, saltText) {
  const salt = saltText
    ? fromB64url(saltText)
    : crypto.getRandomValues(new Uint8Array(16));

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 150000,
      hash: "SHA-256"
    },
    key,
    256
  );

  return {
    hash: b64url(new Uint8Array(bits)),
    salt: b64url(salt)
  };
}

async function safeEqual(a, b) {
  const aa = encoder.encode(String(a));
  const bb = encoder.encode(String(b));

  if (aa.length !== bb.length) {
    return false;
  }

  let diff = 0;

  for (let i = 0; i < aa.length; i++) {
    diff |= aa[i] ^ bb[i];
  }

  return diff === 0;
}

async function sign(payload, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const body = b64url(
    encoder.encode(JSON.stringify(payload))
  );

  const sig = b64url(
    new Uint8Array(
      await crypto.subtle.sign(
        "HMAC",
        key,
        encoder.encode(body)
      )
    )
  );

  return body + "." + sig;
}

async function verifyToken(token, secret) {
  try {
    if (!token || !secret || !token.includes(".")) {
      return null;
    }

    const [body, signature] = token.split(".");

    const payload = JSON.parse(
      decoder.decode(fromB64url(body))
    );

    const expected = await sign(payload, secret);
    const expectedSig = expected.split(".")[1];

    if (!(await safeEqual(signature, expectedSig))) {
      return null;
    }

    if (
      !payload.exp ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return payload;

  } catch {
    return null;
  }
}

async function createSession(user, env) {
  const now = Math.floor(Date.now() / 1000);

  return sign(
    {
      sub: user.id,
      name: user.name,
      role: user.role,
      identifier: user.identifier,
      iat: now,
      exp: now + 7 * 24 * 60 * 60
    },
    env.SESSION_SECRET
  );
}

async function currentUser(request, env) {
  const auth = request.headers.get("Authorization") || "";

  const token = auth.startsWith("Bearer ")
    ? auth.slice(7)
    : "";

  return verifyToken(token, env.SESSION_SECRET);
}

async function authRateLimit(db, key) {
  const now = Math.floor(Date.now() / 1000);

  const row = await db.prepare(
    "SELECT failures, window_started, locked_until FROM auth_attempts WHERE attempt_key = ?"
  ).bind(key).first();

  if (row?.locked_until > now) {
    return {
      blocked: true,
      seconds: row.locked_until - now
    };
  }

  if (!row || now - row.window_started > 900) {
    await db.prepare(
      "INSERT OR REPLACE INTO auth_attempts (attempt_key, failures, window_started, locked_until) VALUES (?, 0, ?, 0)"
    ).bind(key, now).run();
  }

  return {
    blocked: false
  };
}

async function failedLogin(db, key) {
  const now = Math.floor(Date.now() / 1000);

  const row = await db.prepare(
    "SELECT failures, window_started FROM auth_attempts WHERE attempt_key = ?"
  ).bind(key).first();

  const failures =
    row && now - row.window_started <= 900
      ? row.failures + 1
      : 1;

  const start =
    row && now - row.window_started <= 900
      ? row.window_started
      : now;

  const locked = failures >= 5
    ? now + 900
    : 0;

  await db.prepare(
    "INSERT OR REPLACE INTO auth_attempts (attempt_key, failures, window_started, locked_until) VALUES (?, ?, ?, ?)"
  ).bind(key, failures, start, locked).run();
}

async function clearFailures(db, key) {
  await db.prepare(
    "DELETE FROM auth_attempts WHERE attempt_key = ?"
  ).bind(key).run();
}

function requestKey(request, identifier) {
  const ip =
    request.headers.get("CF-Connecting-IP") || "unknown";

  return ip + ":" +
    String(identifier || "").trim().toLowerCase();
}

export default {
  async fetch(request, env) {
    const allowedOrigin =
      env.ALLOWED_ORIGIN ||
      "https://ptalc1.github.io";

    const origin =
      request.headers.get("Origin") || "";

    if (
      origin &&
      allowedOrigin !== "*" &&
      origin !== allowedOrigin
    ) {
      return json(
        { error: "Website origin not authorised." },
        403,
        allowedOrigin
      );
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": allowedOrigin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Vary": "Origin"
        }
      });
    }

    const url = new URL(request.url);

    const path =
      url.pathname.replace(/\/$/, "") || "/";

    if (
      request.method !== "POST" &&
      !(request.method === "GET" && path === "/api/me")
    ) {
      return json(
        { error: "Method not allowed." },
        405,
        allowedOrigin
      );
    }

    try {
      if (path.startsWith("/api/") && !env.DB) {
        return json(
          { error: "The D1 database binding is not configured." },
          500,
          allowedOrigin
        );
      }

      if (
        [
          "/api/register",
          "/api/login",
          "/api/me",
          "/api/logout"
        ].includes(path)
      ) {

        if (path === "/api/me") {
          const user = await currentUser(request, env);

          return user
            ? json(
                {
                  authenticated: true,
                  user: {
                    name: user.name,
                    role: user.role,
                    identifier: user.identifier
                  }
                },
                200,
                allowedOrigin
              )
            : json(
                { authenticated: false },
                401,
                allowedOrigin
              );
        }

        if (path === "/api/logout") {
          return json(
            { success: true },
            200,
            allowedOrigin
          );
        }

        const body = await request.json();

        const identifier = String(
          body.identifier ||
          body.email ||
          body.phone ||
          ""
        ).trim();

        const key = requestKey(request, identifier);

        const limit = await authRateLimit(env.DB, key);

        if (limit.blocked) {
          return json(
            {
              error:
                `Too many attempts. Try again in ${Math.ceil(limit.seconds / 60)} minute(s).`
            },
            429,
            allowedOrigin
          );
        }

        // REGISTRATION

        if (path === "/api/register") {
          const name = String(body.name || "")
            .trim()
            .slice(0, 80);

          const email = normalEmail(body.email);

          const phone = body.phone
            ? normalPhone(body.phone)
            : null;

          const password = String(body.password || "");

          if (name.length < 2) {
            return json(
              { error: "Enter your full name." },
              400,
              allowedOrigin
            );
          }

          if (!email && !phone) {
            return json(
              { error: "Enter an email address or phone number." },
              400,
              allowedOrigin
            );
          }

          if (email && !validIdentifier(email)) {
            return json(
              { error: "Enter a valid email address." },
              400,
              allowedOrigin
            );
          }

          if (phone && !validIdentifier(phone)) {
            return json(
              {
                error: "Enter a valid Kenyan phone number, e.g. 0712345678."
              },
              400,
              allowedOrigin
            );
          }

          if (!/^\d{4}$/.test(password)) {
            return json(
              {
                error: "Your password must contain exactly four digits."
              },
              400,
              allowedOrigin
            );
          }

          if (
            (email && adminEmails(env).includes(email)) ||
            (phone && adminPhones(env).includes(phone))
          ) {
            return json(
              { error: "That administrator identity is reserved." },
              409,
              allowedOrigin
            );
          }

          const saltHash = await passwordHash(password);

          const id = crypto.randomUUID();

          try {
            await env.DB.prepare(
              `INSERT INTO users
              (id, name, email, phone, password_hash, password_salt, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
              .bind(
                id,
                name,
                email || null,
                phone,
                saltHash.hash,
                saltHash.salt,
                Math.floor(Date.now() / 1000)
              )
              .run();

          } catch (e) {
            return json(
              {
                error: "An account with that email or phone number already exists."
              },
              409,
              allowedOrigin
            );
          }

          await clearFailures(env.DB, key);

          const session = await createSession(
            {
              id,
              name,
              role: "user",
              identifier: email || phone
            },
            env
          );

          return json(
            {
              success: true,
              token: session,
              user: {
                name,
                role: "user",
                identifier: email || phone
              }
            },
            201,
            allowedOrigin
          );
        }

        // LOGIN

        if (path === "/api/login") {
          const password = String(body.password || "");

          if (!identifier || !/^\d{4}$/.test(password)) {
            await failedLogin(env.DB, key);

            return json(
              {
                error: "Enter your email or phone number and four-digit password."
              },
              400,
              allowedOrigin
            );
          }

          let user = null;

          if (
            isAdminIdentifier(identifier, env) &&
            env.ADMIN_PASSWORD &&
            await safeEqual(password, env.ADMIN_PASSWORD)
          ) {
            user = {
              id: "admin",
              name: "Administrator",
              role: "admin",
              identifier
            };

          } else if (!isAdminIdentifier(identifier, env)) {

            const normalized = identifier.includes("@")
              ? normalEmail(identifier)
              : normalPhone(identifier);

            const record = await env.DB.prepare(
              "SELECT * FROM users WHERE email = ? OR phone = ? LIMIT 1"
            ).bind(normalized, normalized).first();

            if (record) {
              const calculated = await passwordHash(
                password,
                record.password_salt
              );

              if (
                await safeEqual(
                  calculated.hash,
                  record.password_hash
                )
              ) {
                user = {
                  id: record.id,
                  name: record.name,
                  role: "user",
                  identifier: record.email || record.phone
                };
              }
            }
          }

          if (!user) {
            await failedLogin(env.DB, key);

            return json(
              { error: "Incorrect login details." },
              401,
              allowedOrigin
            );
          }

          await clearFailures(env.DB, key);

          const token = await createSession(user, env);

          return json(
            {
              success: true,
              token,
              user: {
                name: user.name,
                role: user.role,
                identifier: user.identifier
              }
            },
            200,
            allowedOrigin
          );
        }
      }

      // AI ENDPOINT - AUTHENTICATED USERS ONLY

      if (path === "/" || path === "/api/ask") {
        const user = await currentUser(request, env);

        if (!user) {
          return json(
            { error: "Please log in to use the AI tutor." },
            401,
            allowedOrigin
          );
        }

        if (!env.OPENROUTER_API_KEY) {
          return json(
            { error: "AI service is not configured." },
            500,
            allowedOrigin
          );
        }

        const body = await request.json();

        let messages = Array.isArray(body.messages)
          ? body.messages
          : [];

        if (messages.length === 0 && body.question) {
          let question = String(body.question).slice(0, 12000);

          if (body.subject) {
            question =
              "Subject: " + String(body.subject) +
              "\n\n" + question;
          }

          if (body.mode) {
            question +=
              "\n\nAnswer style: " + String(body.mode);
          }

          const content = [];

          const attachment = body.attachment;

          if (attachment?.type === "text") {
            question +=
              "\n\nUploaded document content:\n" +
              String(attachment.text || "").slice(0, 45000);
          }

          if (attachment?.type === "image") {
            const imageData = attachment.data;

            if (
              typeof imageData !== "string" ||
              !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(imageData)
            ) {
              return json(
                { error: "Invalid image attachment." },
                400,
                allowedOrigin
              );
            }

            if (imageData.length > 8 * 1024 * 1024) {
              return json(
                {
                  error: "Image is too large. Upload a smaller image."
                },
                413,
                allowedOrigin
              );
            }

            content.push({
              type: "text",
              text:
                question +
                "\n\nPlease carefully examine the attached image and solve the questions shown."
            });

            content.push({
              type: "image_url",
              image_url: {
                url: imageData
              }
            });
          }

          if (content.length === 0) {
            content.push({
              type: "text",
              text: question
            });
          }

          messages = [
            {
              role: "user",
              content:
                content.length === 1
                  ? content[0].text
                  : content
            }
          ];
        }

        messages = messages
          .filter(m =>
            m &&
            ["user", "assistant"].includes(m.role) &&
            (
              typeof m.content === "string" ||
              Array.isArray(m.content)
            )
          )
          .slice(-20);

        if (!messages.length) {
          return json(
            { error: "Please enter a question." },
            400,
            allowedOrigin
          );
        }

        const model =
          env.AI_MODEL || "openai/gpt-4o-mini";

        const aiResponse = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Authorization":
                `Bearer ${env.OPENROUTER_API_KEY}`,
              "Content-Type": "application/json",
              "HTTP-Referer":
                env.SITE_URL ||
                "https://ptalc1.github.io/scientificai-calc/",
              "X-Title": "Scientific Calculator"
            },
            body: JSON.stringify({
              model,
              messages: [
                {
                  role: "system",
                  content: SYSTEM_PROMPT
                },
                ...messages
              ],
              temperature: 0.3,
              max_tokens: 4000
            })
          }
        );

        const result = await aiResponse.json();

        if (!aiResponse.ok) {
          return json(
            {
              error:
                result.error?.message ||
                "AI request failed."
            },
            502,
            allowedOrigin
          );
        }

        const answer =
          result.choices?.[0]?.message?.content;

        if (!answer) {
          return json(
            { error: "AI returned an empty answer." },
            502,
            allowedOrigin
          );
        }

        return json(
          {
            answer,
            model: result.model || model,
            usage: result.usage || null
          },
          200,
          allowedOrigin
        );
      }

      return json(
        { error: "Endpoint not found." },
        404,
        allowedOrigin
      );

    } catch (error) {
      return json(
        {
          error: "Unable to process your request.",
          details: error?.message || "Unknown error"
        },
        500,
        allowedOrigin
      );
    }
  }
};
