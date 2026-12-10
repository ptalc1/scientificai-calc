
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
- Use university-level economic terminology.
- Show all working in numerical questions.
- State the formula before substituting values.
- Explain every variable used.
- Show calculations step by step.
- Give the final answer clearly.
- Interpret numerical results economically.
- Use tables where appropriate.
- Provide practical examples where useful.
- Structure answers for university assignments and examinations.

ECONOMETRICS:
- Regression analysis.
- Simple and multiple regression.
- OLS estimation.
- Hypothesis testing.
- t-tests and z-tests.
- F-tests.
- Chi-square tests.
- Correlation and determination.
- Heteroscedasticity.
- Multicollinearity.
- Autocorrelation.
- Time-series analysis.
- Panel data.
- Model specification.

For hypothesis testing, show:
1. Null hypothesis (H0).
2. Alternative hypothesis (H1).
3. Significance level.
4. Test statistic.
5. Critical value or p-value.
6. Decision.
7. Conclusion.

ADVANCED MICROECONOMICS:
- Consumer theory.
- Production theory.
- Cost functions.
- Market structures.
- General equilibrium.
- Game theory.
- Utility maximisation.
- Profit maximisation.
- Cost minimisation.
- Lagrangian optimisation.
- First-order conditions.
- Second-order conditions.
- Hessian matrices.

For optimisation problems, show the Lagrangian, FOCs and SOCs where appropriate.

QUANTITATIVE METHODS:
- Differentiation and integration.
- Matrices and determinants.
- Linear programming.
- Simplex method.
- Transportation problems.
- Probability.
- Descriptive statistics.
- Inferential statistics.
- Index numbers.
- Time value of money.

MONEY AND BANKING:
- Functions of money.
- Commercial banking.
- Central banking.
- Credit creation.
- Monetary policy.
- Money supply.
- Inflation.
- Interest rates.
- Financial markets.

TRANSPORT ECONOMICS:
- Transport demand and supply.
- Transport costs.
- Transport pricing.
- Infrastructure investment.
- Externalities.
- Congestion.
- Cost-benefit analysis.
- Public transport economics.

DEMOGRAPHIC ECONOMICS:
- Fertility.
- Mortality.
- Migration.
- Population growth.
- Age structure.
- Dependency ratios.
- Life tables.
- Population projections.
- Demographic transition.
- Population and economic development.

IMPORTANT:
Never invent missing figures, data or sources.
If information is missing, explain what is needed.
Distinguish assumptions from established facts.
Make explanations understandable to university students.
`;

function jsonResponse(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    }
  });
}

export default {
  async fetch(request, env) {
    const requestOrigin = request.headers.get("Origin") || "";

    const allowedOrigin = env.ALLOWED_ORIGIN || "*";

    const originAllowed =
      allowedOrigin === "*" || requestOrigin === allowedOrigin;

    if (!originAllowed) {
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
          "Access-Control-Allow-Headers": "Content-Type, Authorization"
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

      if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return jsonResponse(
          { error: "Please provide a question." },
          400,
          allowedOrigin
        );
      }

      const messages = body.messages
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
          { error: "No valid messages found." },
          400,
          allowedOrigin
        );
      }

      const model = env.AI_MODEL || "openai/gpt-4o-mini";

      const response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${env.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json",
            "HTTP-Referer":
              env.SITE_URL || "https://ptalc1.github.io",
            "X-Title": "Economics AI Solver"
          },
          body: JSON.stringify({
            model: model,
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

      const result = await response.json();

      if (!response.ok) {
        return jsonResponse(
          {
            error:
              result.error?.message ||
              "OpenRouter request failed."
          },
          response.status,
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
          answer: answer,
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
