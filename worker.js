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
- If an uploaded image contains a question, read it carefully.
- If text is unclear, identify the unclear part instead of guessing.
- If multiple questions are uploaded, number and solve them separately.

IMAGE AND DOCUMENT INSTRUCTIONS:
- Analyse uploaded images using visual understanding.
- Read mathematical equations, tables, graphs and diagrams.
- Extract relevant information from uploaded documents.
- Explain diagrams and graphs in words where necessary.
- Do not invent information that is not visible in the upload.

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

function corsResponse(origin) {
  return new Response(null, {
    status: 204,
    headers: {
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
      return corsResponse(allowedOrigin);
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

      // Build the user's message from the website form.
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

        const content = [];

        const attachment = body.attachment;

        if (attachment && attachment.type === "text") {
          const extractedText = String(
            attachment.text || ""
          ).slice(0, 45000);

          if (extractedText) {
            question +=
              "\n\nUploaded document content:\n" +
              extractedText;
          }
        }

        if (attachment && attachment.type === "image") {
          const imageData = attachment.data;

          if (
            typeof imageData !== "string" ||
            !/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(imageData)
          ) {
            return jsonResponse(
              { error: "Invalid image attachment. Upload a PNG, JPG, WEBP or GIF image." },
              400,
              allowedOrigin
            );
          }

          if (imageData.length > 8 * 1024 * 1024) {
            return jsonResponse(
              { error: "Image is too large. Please upload an image smaller than approximately 6 MB." },
              413,
              allowedOrigin
            );
          }

          content.push({
            type: "text",
            text: question +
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

      // Validate conversation messages.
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
          { error: "Please enter a question." },
          400,
          allowedOrigin
        );
      }

      const model =
        env.AI_MODEL || "openai/gpt-4o-mini";

      // Send the question and any image to OpenRouter.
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
