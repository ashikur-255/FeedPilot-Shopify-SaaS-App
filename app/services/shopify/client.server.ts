export interface AdminGraphqlClient {
  graphql: (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response>;
}

export interface GraphqlCostExtension {
  requestedQueryCost?: number;
  actualQueryCost?: number;
  throttleStatus?: {
    maximumAvailable: number;
    currentlyAvailable: number;
    restoreRate: number;
  };
}

export interface GraphqlResponseEnvelope<TData> {
  data?: TData;
  errors?: Array<{
    message: string;
    extensions?: {
      code?: string;
      [key: string]: unknown;
    };
  }>;
  extensions?: {
    cost?: GraphqlCostExtension;
  };
}

export class ShopifyGraphqlError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly errors?: GraphqlResponseEnvelope<unknown>["errors"];

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      errors?: GraphqlResponseEnvelope<unknown>["errors"];
    } = {},
  ) {
    super(message);
    this.name = "ShopifyGraphqlError";
    this.status = options.status;
    this.code = options.code;
    this.errors = options.errors;
  }
}

export interface ExecuteGraphqlOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function isThrottledGraphqlError(errors?: GraphqlResponseEnvelope<unknown>["errors"]): boolean {
  return Boolean(
    errors?.some(
      (err) =>
        err.extensions?.code === "THROTTLED" || err.message.toLowerCase().includes("throttled"),
    ),
  );
}

function computeBackoffMs(
  attempt: number,
  baseDelayMs: number,
  retryAfterHeader?: string | null,
): number {
  if (retryAfterHeader) {
    const parsedSeconds = Number(retryAfterHeader);
    if (!Number.isNaN(parsedSeconds) && parsedSeconds > 0) {
      return Math.min(parsedSeconds * 1000, 16000);
    }
  }
  const exponential = Math.min(baseDelayMs * 2 ** attempt, 16000);
  const jitter = Math.floor(exponential * 0.2 * Math.random());
  return exponential + jitter;
}

/**
 * Executes a Shopify Admin GraphQL request with throttle awareness, exponential backoff,
 * and clean propagation of auth/redirect Response throws.
 */
export async function executeShopifyGraphql<TData>(
  admin: AdminGraphqlClient,
  query: string,
  variables?: Record<string, unknown>,
  options: ExecuteGraphqlOptions = {},
): Promise<{ data: TData; cost?: GraphqlCostExtension }> {
  const maxRetries = options.maxRetries ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 500;
  const sleep = options.sleep ?? defaultSleep;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response;
    try {
      response = await admin.graphql(query, variables ? { variables } : undefined);
    } catch (error) {
      if (error instanceof Response) {
        // Re-auth/redirect responses (302, 401) must bubble to React Router boundary.
        if (
          error.status === 401 ||
          error.status === 403 ||
          (error.status >= 300 && error.status < 400)
        ) {
          throw error;
        }
        if (isRetryableStatus(error.status) && attempt < maxRetries) {
          await sleep(computeBackoffMs(attempt, baseDelayMs, error.headers.get("Retry-After")));
          continue;
        }
        throw new ShopifyGraphqlError(`Shopify GraphQL HTTP ${error.status}`, {
          status: error.status,
        });
      }
      if (attempt < maxRetries) {
        await sleep(computeBackoffMs(attempt, baseDelayMs));
        continue;
      }
      throw new ShopifyGraphqlError(
        error instanceof Error ? error.message : "Network error calling Shopify GraphQL Admin API",
      );
    }

    if (!response.ok) {
      if (isRetryableStatus(response.status) && attempt < maxRetries) {
        await sleep(computeBackoffMs(attempt, baseDelayMs, response.headers.get("Retry-After")));
        continue;
      }
      throw new ShopifyGraphqlError(`Shopify GraphQL HTTP ${response.status}`, {
        status: response.status,
      });
    }

    const envelope = (await response.json()) as GraphqlResponseEnvelope<TData>;

    if (envelope.errors?.length) {
      if (isThrottledGraphqlError(envelope.errors) && attempt < maxRetries) {
        await sleep(computeBackoffMs(attempt, baseDelayMs));
        continue;
      }
      throw new ShopifyGraphqlError(envelope.errors[0]?.message || "Shopify GraphQL error", {
        code: envelope.errors[0]?.extensions?.code,
        errors: envelope.errors,
      });
    }

    if (!envelope.data) {
      throw new ShopifyGraphqlError("Shopify GraphQL response returned no data");
    }

    const available = envelope.extensions?.cost?.throttleStatus?.currentlyAvailable;
    if (typeof available === "number" && available < 100 && baseDelayMs > 0) {
      await sleep(Math.min(500, baseDelayMs));
    }

    return {
      data: envelope.data,
      cost: envelope.extensions?.cost,
    };
  }

  throw new ShopifyGraphqlError("Exceeded maximum Shopify GraphQL retry attempts");
}
