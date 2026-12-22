export interface ShopifyProductVariantNode {
  id: string;
  title: string;
  sku: string | null;
  barcode: string | null;
  price: string;
  compareAtPrice: string | null;
  inventoryQuantity: number | null;
  availableForSale: boolean;
  position: number;
  inventoryItem?: {
    id: string;
    sku: string | null;
  } | null;
}

export interface ShopifyProductImageNode {
  id: string;
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
}

export interface ShopifyProductNode {
  id: string;
  title: string;
  handle: string;
  descriptionHtml: string;
  productType: string;
  vendor: string;
  status: string;
  seo: {
    title: string | null;
    description: string | null;
  } | null;
  category: {
    id: string;
    name: string;
    fullName: string;
  } | null;
  onlineStoreUrl: string | null;
  hasOnlyDefaultVariant: boolean;
  totalInventory: number | null;
  updatedAt: string;
  images: {
    edges: Array<{ node: ShopifyProductImageNode }>;
  };
  variants: {
    edges: Array<{ node: ShopifyProductVariantNode }>;
  };
}

export interface ProductsSyncQueryResult {
  products: {
    pageInfo: {
      hasNextPage: boolean;
      endCursor: string | null;
    };
    edges: Array<{
      cursor: string;
      node: ShopifyProductNode;
    }>;
  };
}

export interface SingleProductQueryResult {
  product: ShopifyProductNode | null;
}

export interface ShopStoreHealthQueryResult {
  shop: {
    name: string;
    email: string | null;
    currencyCode: string;
    enabledPresentmentCurrencies: string[];
    primaryDomain: {
      url: string;
    } | null;
    shopPolicies: Array<{
      id: string;
      type: string;
      title: string;
      url: string;
      body: string;
    }>;
  };
  deliveryProfiles: {
    edges: Array<{
      node: {
        id: string;
        name: string;
        default: boolean;
        profileLocationGroups: Array<{
          locationGroupZones: {
            edges: Array<{
              node: {
                zone: {
                  name: string;
                };
                methodDefinitions: {
                  edges: Array<{
                    node: {
                      id: string;
                      name: string;
                      active: boolean;
                    };
                  }>;
                };
              };
            }>;
          };
        }>;
      };
    }>;
  };
}

const PRODUCT_FIELDS_FRAGMENT = `
  id
  title
  handle
  descriptionHtml
  productType
  vendor
  status
  seo {
    title
    description
  }
  category {
    id
    name
    fullName
  }
  onlineStoreUrl
  hasOnlyDefaultVariant
  totalInventory
  updatedAt
  images(first: 20) {
    edges {
      node {
        id
        url
        altText
        width
        height
      }
    }
  }
  variants(first: 100) {
    edges {
      node {
        id
        title
        sku
        barcode
        price
        compareAtPrice
        inventoryQuantity
        availableForSale
        position
        inventoryItem {
          id
          sku
        }
      }
    }
  }
`;

export const PRODUCTS_SYNC_QUERY = `#graphql
  query FeedPilotSyncProducts($first: Int!, $after: String) {
    products(first: $first, after: $after, sortKey: UPDATED_AT, reverse: true) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        cursor
        node {
          ${PRODUCT_FIELDS_FRAGMENT}
        }
      }
    }
  }
`;

export const SINGLE_PRODUCT_QUERY = `#graphql
  query FeedPilotSingleProduct($id: ID!) {
    product(id: $id) {
      ${PRODUCT_FIELDS_FRAGMENT}
    }
  }
`;

export const SHOP_STORE_HEALTH_QUERY = `#graphql
  query FeedPilotStoreHealth {
    shop {
      name
      email
      currencyCode
      enabledPresentmentCurrencies
      primaryDomain {
        url
      }
      shopPolicies {
        id
        type
        title
        url
        body
      }
    }
    deliveryProfiles(first: 10) {
      edges {
        node {
          id
          name
          default
          profileLocationGroups {
            locationGroupZones(first: 10) {
              edges {
                node {
                  zone {
                    name
                  }
                  methodDefinitions(first: 10) {
                    edges {
                      node {
                        id
                        name
                        active
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

export const CURRENT_BULK_OPERATION_QUERY = `#graphql
  query FeedPilotCurrentBulkOperation($type: BulkOperationType) {
    currentBulkOperation(type: $type) {
      id
      status
      errorCode
      createdAt
      completedAt
      objectCount
      fileSize
      url
    }
  }
`;

export const CURRENT_APP_SUBSCRIPTIONS_QUERY = `#graphql
  query FeedPilotActiveSubscriptions {
    currentAppInstallation {
      activeSubscriptions {
        id
        name
        status
        test
        trialDays
        currentPeriodEnd
        lineItems {
          id
          plan {
            pricingDetails {
              __typename
              ... on AppRecurringPricing {
                interval
                price {
                  amount
                  currencyCode
                }
              }
            }
          }
        }
      }
    }
  }
`;
