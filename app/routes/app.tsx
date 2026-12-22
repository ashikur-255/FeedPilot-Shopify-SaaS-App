import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Outlet, useLoaderData, useNavigation, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";

import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  return { apiKey: process.env.SHOPIFY_API_KEY || "" };
};

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const isNavigating = navigation.state === "loading";

  return (
    <AppProvider apiKey={apiKey}>
      {isNavigating ? (
        <div className="fp-nav-progress" role="progressbar" aria-label="Loading" />
      ) : null}
      <s-app-nav>
        <s-link href="/app">Overview</s-link>
        <s-link href="/app/products">Products</s-link>
        <s-link href="/app/audit">SEO Audit</s-link>
        <s-link href="/app/feed-health">Feed Health</s-link>
        <s-link href="/app/issues">Issues &amp; Bulk Fix</s-link>
        <s-link href="/app/reports">Reports</s-link>
        <s-link href="/app/store-health">Store Health</s-link>
        <s-link href="/app/automation">Automation</s-link>
        <s-link href="/app/billing">Billing</s-link>
        <s-link href="/app/settings">Settings</s-link>
      </s-app-nav>
      <Outlet />
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
