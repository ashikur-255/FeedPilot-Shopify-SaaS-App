import type { ActionFunctionArgs } from "react-router";
import { processShopifyWebhook } from "../services/webhooks/processor.server";

export const action = ({ request }: ActionFunctionArgs) => processShopifyWebhook(request);
