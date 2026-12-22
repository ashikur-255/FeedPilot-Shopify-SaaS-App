import type { ActionFunctionArgs } from "react-router";
import { z } from "zod";
import { authenticate } from "../shopify.server";
import db from "../db.server";

const scopesPayloadSchema = z.object({
  current: z.array(z.string()).default([]),
});

export const action = async ({ request }: ActionFunctionArgs) => {
  const { payload, session, topic, shop } = await authenticate.webhook(request);
  console.info(`[webhook:lifecycle] Verified ${topic} for ${shop}`);

  const parsed = scopesPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    console.warn(`[webhook:lifecycle] Invalid ${topic} payload for ${shop}`);
    return new Response(null, { status: 200 });
  }

  if (session) {
    await db.session.update({
      where: {
        id: session.id,
      },
      data: {
        scope: parsed.data.current.join(","),
      },
    });
  }

  return new Response(null, { status: 200 });
};
