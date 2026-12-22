import { ensureShopInitialized, getShopByDomain } from "../../repositories/shop.repository.server";
import { authenticate } from "../../shopify.server";

/**
 * Authenticates the Shopify Admin request and resolves the tenant-isolated Shop record.
 */
export async function requireShopContext(request: Request) {
  const { admin, session } = await authenticate.admin(request);
  let shop = await getShopByDomain(session.shop);

  if (!shop) {
    await ensureShopInitialized(session.shop);
    shop = await getShopByDomain(session.shop);
  }

  if (!shop) {
    throw new Response("Shop initialization failed", { status: 500 });
  }

  return { admin, session, shop };
}
