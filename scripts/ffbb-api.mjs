import https from "https";

const API = "https://ffbb-api.desimone.fr/api/v1";

export class FFBBApiError extends Error {
  constructor(status, path, details) {
    super(`Erreur API FFBB ${status} sur ${path}: ${details}`);
    this.name = "FFBBApiError";
    this.status = status;
    this.path = path;
  }
}

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      { headers: { Accept: "application/json" } },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          text += chunk;
        });
        response.on("end", () => {
          const status = response.statusCode || 0;
          resolve({ status, ok: status >= 200 && status < 300, text });
        });
      }
    );

    request.setTimeout(30000, () => {
      request.destroy(new Error(`Délai dépassé lors de l'appel à ${url}`));
    });
    request.on("error", reject);
  });
}

export async function apiGet(path, query = {}) {
  const params = new URLSearchParams(query);
  const queryString = params.toString();
  const url = `${API}${path}${queryString ? `?${queryString}` : ""}`;
  const response = await httpsGet(url);

  let body;
  try {
    body = JSON.parse(response.text);
  } catch (error) {
    throw new Error(
      `Réponse non JSON de l'API FFBB (${response.status}) sur ${path}. ` +
        `Début de réponse : ${response.text.slice(0, 300)}`
    );
  }

  if (!response.ok || !body || body.error || body.errors) {
    throw new FFBBApiError(
      response.status,
      path,
      JSON.stringify(body && (body.error || body.errors) || body)
    );
  }

  return body;
}
