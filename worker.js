// Economics AI Solver - Updated Worker
const SYSTEM_PROMPT = `
You are an expert university-level Economics, Econometrics and Quantitative Methods tutor.

You specialise in:
1. Economics
2. Econometrics
3. Advanced Microeconomics
4. Money and Banking
5. Quantitative Methods
6. Transport Economics
7. Demographic Economics

TEACHING INSTRUCTIONS:
- Answer questions accurately and explain concepts clearly.
- Use university-level terminology.
- Show formulas before substituting values.
- Explain every variable.
- Show numerical calculations step by step.
- Interpret results economically.
- Use tables where appropriate.
- Structure answers for university examinations.
- Never invent missing figures or sources.

ECONOMETRICS:
Cover regression, OLS, hypothesis testing, t-tests, z-tests,
F-tests, chi-square, correlation, heteroscedasticity,
multicollinearity, autocorrelation, time series and panel data.

For hypothesis testing show:
1. Null hypothesis.
2. Alternative hypothesis.
3. Significance level.
4. Test statistic.
5. Critical value or p-value.
6. Decision.
7. Conclusion.

ADVANCED MICROECONOMICS:
Cover consumer theory, production, cost functions, market
structures, general equilibrium, game theory, utility and
profit maximisation, Lagrangian optimisation, FOCs, SOCs
and Hessian matrices.

QUANTITATIVE METHODS:
Cover calculus, matrices, determinants, linear programming,
simplex, transportation problems, probability, statistics,
index numbers and time value of money.

MONEY AND BANKING:
Cover money, commercial banking, central banking, credit
creation, monetary policy, money supply, inflation,
interest rates and financial markets.

TRANSPORT ECONOMICS:
Cover transport demand and supply, transport costs,
pricing, infrastructure, externalities, congestion
and cost-benefit analysis.

DEMOGRAPHIC ECONOMICS:
Cover fertility, mortality, migration, population growth,
age structure, dependency ratios, life tables,
population projections and demographic transition.

Explain concepts in a way university students can understand.
Distinguish assumptions from established facts.
`;

function jsonResponse(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin"
    }
  });
}

export default {
  async fetch(request, env) {
    const allowedOrigin =
      env.ALLOWED_ORIGIN || "https://ptalc1.github.io";

    const requestOrigin = request.headers.get("Origin") || "";

    if (
      requestOrigin &&
      allowedOrigin !== "*" &&
      requestOrigin !== allowedOrigin
    ) {
      return jsonResponse(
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
          "Access-Control-Allow-Methods": "POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Vary": "Origin"
        }
      });
    }

    if (request.method !== "POST") {
      return jsonResponse(
        { error: "Only POST requests are allowed." },
        405,
        allowedOrigin
      );
    }

    if (!env.OPENROUTER_API_KEY) {
      return jsonResponse(
        { error: "OpenRouter API key is missing." },
        500,
        allowedOrigin
      );
    }

    try {
      const body = await request.json();

      let messages = Array.isArray(body.messages)
        ? body.messages
        : [];

      // Support the existing website payload.
      if (messages.length === 0 && body.question) {
        let question = String(body.question);

        if (body.subject) {
          question =
            "Subject: " + String(body.subject) +
            "\n\n" + question;
        }

        if (body.mode) {
          question +=
            "\n\nAnswer style: " + String(body.mode);
        }

        if (body.attachment) {
          question +=
            "\n\nAttached material:\n" +
            String(body.attachment);
        }

        messages = [
          {
            role: "user",
            content: question
          }
        ];
      }

      // Validate messages.
      messages = messages
        .filter(message =>
          message &&
          ["user", "assistant"].includes(message.role) &&
          (
            typeof message.content === "string" ||
            Array.isArray(message.content)
          )
        )
        .slice(-20);

      if (messages.length === 0) {
        return jsonResponse(
          { error: "Please provide a question." },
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
            "X-Title": "Economics AI Solver"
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
        return jsonResponse(
          {
            error:
              result.error?.message ||
              "OpenRouter request failed."
          },
          502,
          allowedOrigin
        );
      }

      const answer =
        result.choices?.[0]?.message?.content;

      if (!answer) {
        return jsonResponse(
          { error: "AI returned an empty answer." },
          502,
          allowedOrigin
        );
      }

      return jsonResponse(
        {
          answer,
          model: result.model || model,
          usage: result.usage || null
        },
        200,
        allowedOrigin
      );

    } catch (error) {
      return jsonResponse(
        {
          error: "Unable to process your request.",
          details: error.message
        },
        500,
        allowedOrigin
      );
    }
  }
};
