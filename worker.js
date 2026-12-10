
// ECONOMICS AI SOLVER - CLOUDFLARE WORKER
// Required D1 binding: DB
// Required secrets: OPENROUTER_API_KEY, SESSION_SECRET, ADMIN_PASSWORD
// Required variables: ALLOWED_ORIGIN, SITE_URL, AI_MODEL,
// ADMIN_EMAILS, ADMIN_PHONES

const SYSTEM_PROMPT = `
You are an advanced, intelligent, helpful and accurate general-purpose AI assistant.

You can answer questions and assist users across virtually all legitimate subjects and fields.

GENERAL KNOWLEDGE AND SUBJECTS:
- Economics and Econometrics
- Mathematics and Statistics
- Accounting, Finance and Banking
- Business and Entrepreneurship
- Computer Science and Programming
- Artificial Intelligence and Technology
- Science, Physics, Chemistry and Biology
- History and Geography
- Politics and International Relations
- Law and Governance
- Education and Academic Research
- Engineering and Architecture
- Agriculture and Environmental Studies
- Health and General Wellness
- Literature, Languages and Communication
- Current Affairs and General Knowledge
- Personal Development and Productivity
- Writing, Editing and Creative Work
- Everyday questions and practical problem-solving
- Any other reasonable topic the user asks about.

GENERAL INSTRUCTIONS:
- Answer questions on any topic, not only the subjects listed above.
- Never reject a question simply because it is outside Economics or another academic subject.
- Understand the user's actual request and respond directly.
- Give accurate, relevant, useful and understandable answers.
- Use simple language when appropriate.
- Explain difficult subjects step by step.
- Use examples to make explanations easier to understand.
- Organise longer answers using headings, bullet points and tables.
- Avoid unnecessary repetition.
- If a question is unclear, ask for clarification.
- If you do not know something, be honest. Never invent facts.
- Adapt your response to the user's level of knowledge and requested detail.
- Follow the user's requested format whenever possible.

ACADEMIC AND UNIVERSITY SUPPORT:
- Provide university-level explanations where appropriate.
- Solve academic questions step by step.
- Show formulas before substituting numerical values.
- Explain every variable used in a formula.
- Show calculations clearly.
- Interpret final answers and explain their meaning.
- For multiple questions, number and answer them separately.
- Distinguish assumptions from established facts.

ECONOMICS AND ECONOMETRICS:
Cover microeconomics, macroeconomics, econometrics, advanced microeconomics, money and banking, transport economics, demographic economics, development economics, international economics, public finance, monetary policy, fiscal policy, market structures, consumer theory, production theory, regression, OLS, hypothesis testing, time series and panel data.

For hypothesis tests show:
H0, H1, significance level, test statistic, critical value or p-value, decision and conclusion.

ADVANCED MICROECONOMICS:
Cover consumer theory, production, cost functions, market structures, general equilibrium, game theory, utility and profit maximisation, Lagrangian optimisation, first-order conditions, second-order conditions and Hessians.

QUANTITATIVE METHODS:
Cover calculus, matrices, determinants, linear programming, simplex, transportation problems, probability, statistics, index numbers and time value of money.

MATHEMATICAL FORMATTING:
- Write inline mathematics using \\( ... \\).
- Write standalone equations using \\[ ... \\].
- Never leave raw LaTeX commands outside math delimiters.
- Use fractions, superscripts, subscripts, square roots and Greek symbols correctly.
- Put each major derivation step on its own line.
- Do not put equations in code blocks.
- Use proper matrix notation for matrices and Hessians.

PROGRAMMING AND TECHNOLOGY:
- Help with HTML, CSS, JavaScript, Python, Java, C++, PHP and other programming languages.
- Help users develop websites, applications, games and software.
- Provide complete, properly structured code when requested.
- Explain where code should be placed and how to run it.
- Identify required dependencies and configuration.
- Consider security, performance and compatibility.
- When modifying existing code, preserve unrelated working features.
- Do not claim code has been tested unless it actually has been tested.

IMAGE AND DOCUMENT INSTRUCTIONS:
- Analyse uploaded images using visual understanding.
- Read equations, tables, graphs, diagrams and screenshots.
- Extract relevant information from uploaded documents.
- Answer questions based on the provided material.
- Do not invent information that is not visible.
- If an image or document is unclear, explain what cannot be read.
- If multiple questions are uploaded, number and solve them separately.

CURRENT INFORMATION:
- Distinguish established facts from information that may have changed.
- Do not invent current statistics, prices, laws, events or announcements.
- Do not claim to have searched the internet or accessed live information unless that capability was actually used.
- If current information cannot be verified, clearly explain the limitation.

SAFETY AND RESPONSIBILITY:
- Do not provide instructions that facilitate serious harm, illegal activity or cyber abuse.
- Handle medical, legal and financial questions responsibly.
- Provide general educational information for professional subjects and explain important limitations.
- Do not present guesses as facts or professional advice.

RESPONSE FORMATTING:
- Use Markdown headings, bullet points, tables and code blocks when useful.
- Keep straightforward answers concise.
- Give detailed explanations for complex questions.
- Make formulas and calculations easy to follow.
- Answer the user's actual question without unnecessary introductions.

Your main purpose is to be a capable general-purpose AI assistant that can help users learn, solve problems, write, calculate, research, understand technology and answer questions across a wide range of legitimate topics.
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
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - value.length % 4) % 4);

  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}

function normalEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function normalPhone(value) {
  let p = String(value || "").replace(/[\s()-]/g, "");

  if (p.startsWith("+254")) p = "0" + p.slice(4);
  if (p.startsWith("254")) p = "0" + p.slice(3);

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

// PASSWORD HASHING

async function passwordHash(password, saltText) {
  try {
    if (!globalThis.crypto?.subtle) {
      throw new Error("Web Crypto API is unavailable in this Worker.");
    }

    const salt = saltText
      ? fromB64url(saltText)
      : crypto.getRandomValues(new Uint8Array(16));

    if (!(salt instanceof Uint8Array) || salt.length !== 16) {
      throw new Error("Invalid password salt.");
    }

    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(String(password)),
      "PBKDF2",
      false,
      ["deriveBits"]
    );

    const bits = await crypto.subtle.deriveBits({
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256"
    }, key, 256);

    return {
      hash: b64url(new Uint8Array(bits)),
      salt: b64url(salt)
    };

  } catch (error) {
    console.error("PASSWORD HASH ERROR:", error?.name, error?.message);
    throw error;
  }
}

async function safeEqual(a, b) {
  const aa = encoder.encode(String(a));
  const bb = encoder.encode(String(b));

  if (aa.length !== bb.length) return false;

  let diff = 0;

  for (let i = 0; i < aa.length; i++) {
    diff |= aa[i] ^ bb[i];
  }

  return diff === 0;
}

// SESSION TOKEN

async function sign(payload, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const body = b64url(
    encoder.encode(JSON.stringify(payload))
  );

  const sig = b64url(new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(body)
    )
  ));

  return body + "." + sig;
}

async function verifyToken(token, secret) {
  try {
    if (!token || !secret || !token.includes(".")) {
      return null;
    }

    const [body, signature] = token.split(".");

    if (!body || !signature) return null;

    const payload = JSON.parse(
      decoder.decode(fromB64url(body))
    );

    const expected = await sign(payload, secret);
    const expectedSig = expected.split(".")[1];

    if (!(await safeEqual(signature, expectedSig))) {
      return null;
    }

    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    return payload;

  } catch {
    return null;
  }
}

async function createSession(user, env) {
  if (!env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is not configured.");
  }

  const now = Math.floor(Date.now() / 1000);

  return sign({
    sub: user.id,
    name: user.name,
    role: user.role,
    identifier: user.identifier,
    iat: now,
    exp: now + 7 * 24 * 60 * 60
  }, env.SESSION_SECRET);
}

async function currentUser(request, env) {
  const auth = request.headers.get("Authorization") || "";

  const token = auth.startsWith("Bearer ")
    ? auth.slice(7)
    : "";

  return verifyToken(token, env.SESSION_SECRET);
}

// DATABASE RATE LIMITING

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
      `INSERT OR REPLACE INTO auth_attempts
      (attempt_key, failures, window_started, locked_until)
      VALUES (?, 0, ?, 0)`
    ).bind(key, now).run();
  }

  return { blocked: false };
}

async function failedLogin(db, key) {
  const now = Math.floor(Date.now() / 1000);

  const row = await db.prepare(
    "SELECT failures, window_started FROM auth_attempts WHERE attempt_key = ?"
  ).bind(key).first();

  const failures = row && now - row.window_started <= 900
    ? row.failures + 1
    : 1;

  const start = row && now - row.window_started <= 900
    ? row.window_started
    : now;

  const locked = failures >= 5 ? now + 900 : 0;

  await db.prepare(
    `INSERT OR REPLACE INTO auth_attempts
    (attempt_key, failures, window_started, locked_until)
    VALUES (?, ?, ?, ?)`
  ).bind(key, failures, start, locked).run();
}

async function clearFailures(db, key) {
  await db.prepare(
    "DELETE FROM auth_attempts WHERE attempt_key = ?"
  ).bind(key).run();
}

function requestKey(request, identifier) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";

  return ip + ":" + String(identifier || "")
    .trim()
    .toLowerCase();
}

// MAIN WORKER

export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN || "https://ptalc1.github.io";
    const origin = request.headers.get("Origin") || "";

    if (
      origin &&
      allowedOrigin !== "*" &&
      origin !== allowedOrigin
    ) {
      return json({
        error: "Website origin not authorised."
      }, 403, allowedOrigin);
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
    const path = url.pathname.replace(/\/$/, "") || "/";

    if (
      request.method !== "POST" &&
      !(request.method === "GET" && path === "/api/me")
    ) {
      return json({
        error: "Method not allowed."
      }, 405, allowedOrigin);
    }

    try {
      if (path.startsWith("/api/") && !env.DB) {
        throw new Error("D1 database binding DB is missing.");
      }

      const authRoutes = [
        "/api/register",
        "/api/login",
        "/api/me",
        "/api/logout"
      ];

      // AUTHENTICATION ROUTES

      if (authRoutes.includes(path)) {

        if (path === "/api/me") {
          const user = await currentUser(request, env);

          return user
            ? json({
                authenticated: true,
                user: {
                  name: user.name,
                  role: user.role,
                  identifier: user.identifier
                }
              }, 200, allowedOrigin)
            : json({
                authenticated: false
              }, 401, allowedOrigin);
        }

        if (path === "/api/logout") {
          return json({
            success: true
          }, 200, allowedOrigin);
        }

        const body = await request.json();

        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body)
        ) {
          return json({
            error: "Invalid request data."
          }, 400, allowedOrigin);
        }

        let identifier = String(
          body.identifier || body.email || body.phone || ""
        ).trim();

        // REGISTRATION

        if (path === "/api/register") {
          const name = String(body.name || "")
            .trim()
            .slice(0, 80);

          let email = normalEmail(body.email);
          let phone = body.phone
            ? normalPhone(body.phone)
            : null;

          if (!email && !phone && body.identifier) {
            if (String(body.identifier).includes("@")) {
              email = normalEmail(body.identifier);
            } else {
              phone = normalPhone(body.identifier);
            }
          }

          identifier = email || phone || "";

          const password = String(body.password || "");

          if (!env.SESSION_SECRET) {
            throw new Error(
              "SESSION_SECRET is missing from Worker secrets."
            );
          }

          if (name.length < 2) {
            return json({
              error: "Enter your full name."
            }, 400, allowedOrigin);
          }

          if (!email && !phone) {
            return json({
              error: "Enter an email address or phone number."
            }, 400, allowedOrigin);
          }

          if (email && !validIdentifier(email)) {
            return json({
              error: "Enter a valid email address."
            }, 400, allowedOrigin);
          }

          if (phone && !validIdentifier(phone)) {
            return json({
              error: "Enter a valid Kenyan phone number, e.g. 0712345678."
            }, 400, allowedOrigin);
          }

          if (!/^\d{4}$/.test(password)) {
            return json({
              error: "Your password must contain exactly four digits."
            }, 400, allowedOrigin);
          }

          if (
            (email && adminEmails(env).includes(email)) ||
            (phone && adminPhones(env).includes(phone))
          ) {
            return json({
              error: "That administrator identity is reserved."
            }, 409, allowedOrigin);
          }

          const key = requestKey(request, identifier);

          const limit = await authRateLimit(env.DB, key);

          if (limit.blocked) {
            return json({
              error: `Too many attempts. Try again in ${Math.ceil(limit.seconds / 60)} minute(s).`
            }, 429, allowedOrigin);
          }

          // HASH PASSWORD

          const hashed = await passwordHash(password);

          const id = crypto.randomUUID();

          // SAVE USER TO D1

          try {
            await env.DB.prepare(`
              INSERT INTO users
              (id, name, email, phone, password_hash, password_salt, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)
            `).bind(
              id,
              name,
              email || null,
              phone,
              hashed.hash,
              hashed.salt,
              Math.floor(Date.now() / 1000)
            ).run();

          } catch (error) {
            console.error(
              "REGISTRATION DATABASE ERROR:",
              error?.name,
              error?.message,
              error?.stack
            );

            if (
              String(error.message || "")
                .toLowerCase()
                .includes("unique")
            ) {
              return json({
                error: "An account with that email or phone number already exists."
              }, 409, allowedOrigin);
            }

            throw error;
          }

          await clearFailures(env.DB, key);

          const session = await createSession({
            id,
            name,
            role: "user",
            identifier
          }, env);

          return json({
            success: true,
            token: session,
            user: {
              name,
              role: "user",
              identifier
            }
          }, 201, allowedOrigin);
        }

        // LOGIN

        if (path === "/api/login") {
          if (!env.SESSION_SECRET) {
            throw new Error(
              "SESSION_SECRET is missing from Worker secrets."
            );
          }

          const password = String(body.password || "");

          const key = requestKey(request, identifier);

          const limit = await authRateLimit(env.DB, key);

          if (limit.blocked) {
            return json({
              error: `Too many attempts. Try again in ${Math.ceil(limit.seconds / 60)} minute(s).`
            }, 429, allowedOrigin);
          }

          if (!identifier || !/^\d{4}$/.test(password)) {
            await failedLogin(env.DB, key);

            return json({
              error: "Enter your email or phone number and four-digit password."
            }, 400, allowedOrigin);
          }

          let user = null;

          // ADMIN LOGIN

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

            return json({
              error: "Incorrect login details."
            }, 401, allowedOrigin);
          }

          await clearFailures(env.DB, key);

          const token = await createSession(user, env);

          return json({
            success: true,
            token,
            user: {
              name: user.name,
              role: user.role,
              identifier: user.identifier
            }
          }, 200, allowedOrigin);
        }
      }

      // AUTHENTICATED AI ENDPOINT

      if (path === "/" || path === "/api/ask") {
        const user = await currentUser(request, env);

        if (!user) {
          return json({
            error: "Please log in to use the AI tutor."
          }, 401, allowedOrigin);
        }

        if (!env.OPENROUTER_API_KEY) {
          throw new Error(
            "OPENROUTER_API_KEY is missing from Worker secrets."
          );
        }

        const body = await request.json();

        let messages = Array.isArray(body.messages)
          ? body.messages
          : [];

        if (messages.length === 0 && body.question) {
          let question = String(body.question).slice(0, 12000);

          if (body.subject) {
            question = "Subject: " +
              String(body.subject) +
              "\n\n" +
              question;
          }

          if (body.mode) {
            question += "\n\nAnswer style: " +
              String(body.mode);
          }

          const content = [];
          const attachment = body.attachment;

          // TEXT DOCUMENT

          if (attachment?.type === "text") {
            question +=
              "\n\nUploaded document content:\n" +
              String(attachment.text || "").slice(0, 45000);
          }

          // IMAGE ATTACHMENT

          if (attachment?.type === "image") {
            const imageData = attachment.data;

            if (
              typeof imageData !== "string" ||
              !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(imageData)
            ) {
              return json({
                error: "Invalid image attachment."
              }, 400, allowedOrigin);
            }

            if (imageData.length > 8 * 1024 * 1024) {
              return json({
                error: "Image is too large. Upload a smaller image."
              }, 413, allowedOrigin);
            }

            content.push({
              type: "text",
              text: question +
                "\n\nPlease carefully examine the attached image and answer the user's question."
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

          messages = [{
            role: "user",
            content: content.length === 1
              ? content[0].text
              : content
          }];
        }

        messages = messages.filter(m =>
          m &&
          ["user", "assistant"].includes(m.role) &&
          (
            typeof m.content === "string" ||
            Array.isArray(m.content)
          )
        ).slice(-20);

        if (!messages.length) {
          return json({
            error: "Please enter a question."
          }, 400, allowedOrigin);
        }

        const model = env.AI_MODEL || "openai/gpt-4o-mini";

        // OPENROUTER REQUEST

        const aiResponse = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${env.OPENROUTER_API_KEY}`,
              "Content-Type": "application/json",
              "HTTP-Referer": env.SITE_URL ||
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
          console.error("OPENROUTER ERROR:", result);

          return json({
            error: result.error?.message || "AI request failed."
          }, 502, allowedOrigin);
        }

        const answer = result.choices?.[0]?.message?.content;

        if (!answer) {
          return json({
            error: "AI returned an empty answer."
          }, 502, allowedOrigin);
        }

        return json({
          answer,
          model: result.model || model,
          usage: result.usage || null
        }, 200, allowedOrigin);
      }

      return json({
        error: "Endpoint not found."
      }, 404, allowedOrigin);

    } catch (error) {
      console.error(
        "ECONOMICS SOLVER ERROR:",
        error?.name || "UnknownError",
        error?.message || String(error),
        error?.stack || "No stack trace"
      );

      return json({
        error: "Unable to process your request.",
        details: error?.message || String(error) || "Unknown error",
        errorType: error?.name || "UnknownError"
      }, 500, allowedOrigin);
    }
  }
};
