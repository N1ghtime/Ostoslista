import { extract, recipeURL } from "../companion/recipes.mjs";

const origin = "https://n1ghtime.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  Vary: "Origin",
};

async function boundedText(message, limit) {
  const reader = message.body?.getReader();
  if (!reader) throw Error();
  let size = 0,
    text = "";
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error();
    }
    text += decoder.decode(value, { stream: true });
  }
}

// No account credentials or page contents are forwarded from the browser.
export async function handleRecipe(request, env, load = fetch) {
  const deny = (status) => new Response(null, { status, headers });
  const path = new URL(request.url);
  if (path.pathname !== "/recipe" || path.search) return deny(404);
  if (request.headers.get("Origin") !== origin) return deny(403);
  if (request.method === "OPTIONS") return deny(204);
  if (request.method !== "POST") return deny(405);
  if (request.headers.get("Content-Type") !== "application/json")
    return deny(415);
  if (!(await env.RECIPE_LIMIT.limit({ key: "recipes" })).success)
    return deny(429);
  let url;
  try {
    const body = JSON.parse(await boundedText(request, 2048));
    if (Object.keys(body).length !== 1) return deny(400);
    url = recipeURL(body.url);
  } catch {
    return deny(400);
  }
  try {
    const page = await load(url, {
      redirect: "manual",
      headers: {
        Accept: "text/html",
        "User-Agent": "Ostoslista/1.0 (recipe reader)",
      },
      signal: AbortSignal.timeout(9000),
    });
    if (
      page.status !== 200 ||
      !/^text\/html\b/i.test(page.headers.get("Content-Type") || "")
    ) {
      await page.body?.cancel();
      return deny(422);
    }
    const recipe = extract(await boundedText(page, 4000000), url);
    return Response.json(recipe, { headers });
  } catch {
    return deny(422);
  }
}

export default {
  fetch(request, env) {
    return handleRecipe(request, env);
  },
};
