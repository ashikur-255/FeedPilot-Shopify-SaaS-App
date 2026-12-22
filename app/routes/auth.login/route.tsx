import { useState } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useActionData, useLoaderData } from "react-router";

import { APP_CONFIG } from "../../config/app.config";
import { login } from "../../shopify.server";
import { loginErrorMessage } from "./error.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const errors = loginErrorMessage(await login(request));

  return { errors };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const errors = loginErrorMessage(await login(request));

  return {
    errors,
  };
};

export default function Auth() {
  const loaderData = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const [shop, setShop] = useState("");
  const { errors } = actionData || loaderData;

  return (
    <>
      <script src="https://cdn.shopify.com/shopifycloud/polaris-2.js" />
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px 16px",
          backgroundColor: "var(--fp-background)",
        }}
      >
        <div style={{ width: "100%", maxWidth: 460 }}>
          <s-page>
            <form method="post" target="_top">
              <s-section heading={`Sign in to ${APP_CONFIG.name}`}>
                <s-stack direction="block" gap="base">
                  {errors.shop ? (
                    <s-banner tone="critical" heading="Invalid store domain">
                      {errors.shop}
                    </s-banner>
                  ) : null}
                  <s-text-field
                    name="shop"
                    label="Shopify store domain"
                    details="Enter your myshopify.com domain (e.g., example.myshopify.com)"
                    value={shop}
                    onChange={(e) => setShop(e.currentTarget.value)}
                    autocomplete="on"
                    error={errors.shop}
                  ></s-text-field>
                  <s-button type="submit" variant="primary">
                    Continue to Shopify
                  </s-button>
                </s-stack>
              </s-section>
            </form>
          </s-page>
        </div>
      </div>
    </>
  );
}
