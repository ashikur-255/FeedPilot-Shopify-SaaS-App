import { APP_CONFIG } from "../config/app.config";

export async function loader() {
  return Response.json(
    {
      status: "ok",
      app: APP_CONFIG.name,
      apiVersion: APP_CONFIG.apiVersion,
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
