import type { OpenAPIV3 } from "openapi-types";

/**
 * OpenAPI 3.0 specification for the Inventory Management System API.
 * Served interactively at /api/docs (Swagger UI) and as raw JSON at
 * /api/docs/swagger.json. Keep in sync with backend/routes + services.
 */

const ok = (data: OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject): OpenAPIV3.SchemaObject => ({
    type: "object",
    required: ["success", "data"],
    properties: {
        success: { type: "boolean", enum: [true] },
        data
    }
});

const uuid = { type: "string", format: "uuid" } as const;
const dateTime = { type: "string", format: "date-time" } as const;
const decimalString = { type: "string", description: "Decimal serialized as a string (e.g. \"199999.00\")" } as const;
const idParam: OpenAPIV3.ParameterObject = {
    name: "id",
    in: "path",
    required: true,
    description: "Resource UUID",
    schema: uuid
};

export const openapiSpec: OpenAPIV3.Document = {
    openapi: "3.0.3",
    info: {
        title: "Inventory Management System API",
        version: "1.0.0",
        description:
            "Inventory + warehouse + order management backend built with Express 5, Prisma 7, and PostgreSQL.\n\n" +
            "All responses follow `{ \"success\": true, \"data\": … }` (or `{ \"success\": false, \"message\": … }` on error).\n" +
            "Protected endpoints require `Authorization: Bearer <token>`, obtained from register/login (7-day expiry).\n\n" +
            "Seeded admin: `admin@example.com` / `admin123`. See the README for the full guide."
    },
    servers: [{ url: "http://localhost:5000/api", description: "Local development" }],
    tags: [
        { name: "Health", description: "Ops probes" },
        { name: "Auth", description: "Register and login" },
        { name: "Products", description: "Catalog: read public, writes STAFF+, delete ADMIN" },
        { name: "Suppliers", description: "Catalog: read public, writes STAFF+, delete ADMIN" },
        { name: "Locations", description: "Catalog: read public, writes STAFF+, delete ADMIN" },
        { name: "Inventory", description: "Stock levels, adjustments, returns, audit trail" },
        { name: "Orders", description: "Customer orders with atomic stock reservations" },
        { name: "Purchase Orders", description: "Procurement, STAFF+" },
        { name: "Transfers", description: "Inter-location stock transfers, STAFF+" },
        { name: "Reports", description: "Valuation, COGS, low stock, STAFF+" }
    ],
    paths: {
        "/": {
            get: {
                tags: ["Health"],
                summary: "API root",
                description: "Simple liveness message.",
                responses: {
                    "200": {
                        description: "API is working",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["success", "message"],
                                    properties: {
                                        success: { type: "boolean", enum: [true] },
                                        message: { type: "string" }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
        "/health": {
            get: {
                tags: ["Health"],
                summary: "Health probe",
                description:
                    "Pings the database and reports process uptime. 200 when healthy, 503 when the database is unreachable.",
                security: [],
                responses: {
                    "200": {
                        description: "Service and database are healthy",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/HealthPayload" }) } }
                    },
                    "503": {
                        description: "Database unreachable",
                        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } }
                    }
                }
            }
        },
        "/auth/register": {
            post: {
                tags: ["Auth"],
                summary: "Register a customer",
                description: "Self-registration always creates a CUSTOMER role. Returns the user plus a JWT.",
                security: [],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["email", "password"],
                                properties: {
                                    email: { type: "string", format: "email" },
                                    password: { type: "string", minLength: 1 }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "201": {
                        description: "Registered",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/AuthResult" }) } }
                    },
                    "400": { description: "email and password are required", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Email already registered", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/auth/login": {
            post: {
                tags: ["Auth"],
                summary: "Log in",
                description: "Returns the user plus a JWT valid for 7 days.",
                security: [],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["email", "password"],
                                properties: {
                                    email: { type: "string", format: "email" },
                                    password: { type: "string", minLength: 1 }
                                }
                            }
                        }
                    }
                },
                responses: {
                    "200": {
                        description: "Logged in",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/AuthResult" }) } }
                    },
                    "401": { description: "Invalid email or password", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/products": {
            get: {
                tags: ["Products"],
                summary: "List products",
                description: "Public. Active products, newest first.",
                security: [],
                responses: {
                    "200": {
                        description: "Products",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/Product" } })
                            }
                        }
                    }
                }
            },
            post: {
                tags: ["Products"],
                summary: "Create a product",
                description: "Requires ADMIN or STAFF.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/ProductInput" } } }
                },
                responses: {
                    "201": {
                        description: "Created",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Product" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "SKU already exists", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/products/{id}": {
            parameters: [idParam],
            get: {
                tags: ["Products"],
                summary: "Get a product",
                security: [],
                responses: {
                    "200": {
                        description: "Product",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Product" }) } }
                    },
                    "404": { description: "Product not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            put: {
                tags: ["Products"],
                summary: "Update a product",
                description: "Requires ADMIN or STAFF. Full replacement of the product fields.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/ProductInput" } } }
                },
                responses: {
                    "200": {
                        description: "Updated",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Product" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Product not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            delete: {
                tags: ["Products"],
                summary: "Delete a product",
                description: "Requires ADMIN. Soft delete (`isActive = false`).",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Deleted",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Product" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Product not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/suppliers": {
            get: {
                tags: ["Suppliers"],
                summary: "List suppliers",
                security: [],
                responses: {
                    "200": {
                        description: "Suppliers",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/Supplier" } })
                            }
                        }
                    }
                }
            },
            post: {
                tags: ["Suppliers"],
                summary: "Create a supplier",
                description: "Requires ADMIN or STAFF.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/SupplierInput" } } }
                },
                responses: {
                    "201": {
                        description: "Created",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Supplier" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/suppliers/{id}": {
            parameters: [idParam],
            get: {
                tags: ["Suppliers"],
                summary: "Get a supplier",
                security: [],
                responses: {
                    "200": {
                        description: "Supplier",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Supplier" }) } }
                    },
                    "404": { description: "Supplier not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            put: {
                tags: ["Suppliers"],
                summary: "Update a supplier",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/SupplierInput" } } }
                },
                responses: {
                    "200": {
                        description: "Updated",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Supplier" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Supplier not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            delete: {
                tags: ["Suppliers"],
                summary: "Delete a supplier",
                description: "Requires ADMIN. Soft delete.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Deleted",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Supplier" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Supplier not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/locations": {
            get: {
                tags: ["Locations"],
                summary: "List locations",
                description: "Public. Ordered by `priority` ascending.",
                security: [],
                responses: {
                    "200": {
                        description: "Locations",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/Location" } })
                            }
                        }
                    }
                }
            },
            post: {
                tags: ["Locations"],
                summary: "Create a location",
                description: "Requires ADMIN or STAFF.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/LocationInput" } } }
                },
                responses: {
                    "201": {
                        description: "Created",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Location" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/locations/{id}": {
            parameters: [idParam],
            get: {
                tags: ["Locations"],
                summary: "Get a location",
                security: [],
                responses: {
                    "200": {
                        description: "Location",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Location" }) } }
                    },
                    "404": { description: "Location not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            put: {
                tags: ["Locations"],
                summary: "Update a location",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/LocationInput" } } }
                },
                responses: {
                    "200": {
                        description: "Updated",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Location" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Location not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            delete: {
                tags: ["Locations"],
                summary: "Delete a location",
                description: "Requires ADMIN. Soft delete.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Deleted",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Location" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Location not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/inventory": {
            get: {
                tags: ["Inventory"],
                summary: "List inventory",
                description: "Public. Every row includes the computed `quantityAvailable` (`onHand - reserved`).",
                security: [],
                parameters: [
                    { name: "productId", in: "query", required: false, schema: uuid },
                    { name: "locationId", in: "query", required: false, schema: uuid }
                ],
                responses: {
                    "200": {
                        description: "Inventory rows",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/InventoryItem" } })
                            }
                        }
                    }
                }
            }
        },
        "/inventory/available/{productId}": {
            get: {
                tags: ["Inventory"],
                summary: "Available stock for a product",
                description: "Public. Per-location availability, best fulfillment source (lowest priority) first.",
                security: [],
                parameters: [
                    { name: "productId", in: "path", required: true, schema: uuid }
                ],
                responses: {
                    "200": {
                        description: "Per-location availability",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/InventoryItem" } })
                            }
                        }
                    }
                }
            }
        },
        "/inventory/movements": {
            get: {
                tags: ["Inventory"],
                summary: "Stock movement audit trail",
                description:
                    "Requires ADMIN or STAFF. Newest first, with product / location / performer joined in. Every filter is optional.",
                security: [{ bearerAuth: [] }],
                parameters: [
                    { name: "referenceType", in: "query", required: false, schema: { $ref: "#/components/schemas/MovementReferenceType" } },
                    { name: "referenceId", in: "query", required: false, description: "e.g. an order id — trace every change it caused", schema: uuid },
                    { name: "productId", in: "query", required: false, schema: uuid },
                    { name: "locationId", in: "query", required: false, schema: uuid },
                    { name: "type", in: "query", required: false, schema: { $ref: "#/components/schemas/MovementType" } },
                    { name: "performedById", in: "query", required: false, schema: uuid },
                    { name: "limit", in: "query", required: false, description: "1–200", schema: { type: "integer", minimum: 1, maximum: 200, default: 50 } },
                    { name: "offset", in: "query", required: false, schema: { type: "integer", minimum: 0, default: 0 } }
                ],
                responses: {
                    "200": {
                        description: "Movement rows",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/StockMovement" } })
                            }
                        }
                    },
                    "400": { description: "Invalid query parameters", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/inventory/adjust": {
            post: {
                tags: ["Inventory"],
                summary: "Cycle-count adjustment",
                description: "Requires ADMIN or STAFF. Forces `quantityOnHand` to `newCount` and writes an ADJUSTMENT movement with the delta.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/AdjustInput" } } }
                },
                responses: {
                    "200": {
                        description: "Adjusted inventory row",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/InventoryItem" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "No inventory record at that product/location", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/inventory/return": {
            post: {
                tags: ["Inventory"],
                summary: "Return stock",
                description:
                    "Requires ADMIN or STAFF. Puts returned stock back on hand. Resellable writes RETURN_RESELLABLE, damaged writes RETURN_DAMAGED.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/ReturnInput" } } }
                },
                responses: {
                    "200": {
                        description: "Updated inventory row",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/InventoryItem" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "No inventory record at that product/location", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/orders": {
            get: {
                tags: ["Orders"],
                summary: "List orders",
                description: "Customers see their own orders; ADMIN/STAFF see all.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Orders",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/OrderListRow" } })
                            }
                        }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            post: {
                tags: ["Orders"],
                summary: "Place an order",
                description:
                    "Reserves stock atomically per line inside one transaction. Products without enough stock reject with 409 (unless they allow backorders, in which case the order is created as BACKORDERED).",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/OrderInput" } } }
                },
                responses: {
                    "201": {
                        description: "Order placed (PENDING or BACKORDERED)",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Order" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Product not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Insufficient stock (whole order rolled back)", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/orders/{id}": {
            parameters: [idParam],
            get: {
                tags: ["Orders"],
                summary: "Get an order",
                description: "Customers are restricted to their own orders (403 otherwise).",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Order with items, products, and reservations",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Order" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Another customer's order", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Order not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/orders/{id}/pay": {
            parameters: [idParam],
            post: {
                tags: ["Orders"],
                summary: "Pay an order",
                description: "Owner only (or staff/admin). `PENDING → PAID`. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Paid order",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Order" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Another customer's order", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Order not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/orders/{id}/ship": {
            parameters: [idParam],
            post: {
                tags: ["Orders"],
                summary: "Ship an order",
                description:
                    "Requires ADMIN or STAFF. Consumes ACTIVE reservations (SALE movements, lines fulfilled) → SHIPPED, or PARTIALLY_FULFILLED when some lines remain. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Shipped order",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Order" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Order not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition or reservation mismatch", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/orders/{id}/cancel": {
            parameters: [idParam],
            post: {
                tags: ["Orders"],
                summary: "Cancel an order",
                description:
                    "Owner only (or staff/admin). Releases ACTIVE reservations back to stock (RESERVATION_RELEASED movements) → CANCELLED. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Cancelled order",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Order" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Another customer's order", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Order not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/orders/{id}/deliver": {
            parameters: [idParam],
            post: {
                tags: ["Orders"],
                summary: "Deliver an order",
                description: "Requires ADMIN or STAFF. `SHIPPED → DELIVERED`. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Delivered order",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Order" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Order not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/purchase-orders": {
            get: {
                tags: ["Purchase Orders"],
                summary: "List purchase orders",
                description: "Requires ADMIN or STAFF.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Purchase orders",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/PurchaseOrder" } })
                            }
                        }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            post: {
                tags: ["Purchase Orders"],
                summary: "Create a purchase order",
                description: "Requires ADMIN or STAFF. Creates a DRAFT PO.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/PurchaseOrderInput" } } }
                },
                responses: {
                    "201": {
                        description: "Created",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/PurchaseOrder" }) } }
                    },
                    "400": { description: "Validation error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Supplier or location not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/purchase-orders/{id}": {
            parameters: [idParam],
            get: {
                tags: ["Purchase Orders"],
                summary: "Get a purchase order",
                description: "Requires ADMIN or STAFF. Includes items with products, supplier, and location.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Purchase order",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/PurchaseOrder" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Purchase order not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/purchase-orders/{id}/receive": {
            parameters: [idParam],
            post: {
                tags: ["Purchase Orders"],
                summary: "Receive stock against a PO",
                description:
                    "Requires ADMIN or STAFF. `id` in the body is a PO line item id. Auto `DRAFT → SENT`; weighted-average cost update; PURCHASE_RECEIPT movement. PO becomes RECEIVED when all lines are complete, else PARTIALLY_RECEIVED.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/ReceiveInput" } } }
                },
                responses: {
                    "200": {
                        description: "Updated purchase order",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/PurchaseOrder" }) } }
                    },
                    "400": { description: "Receiving more than ordered", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "PO or PO item not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "PO is CLOSED or CANCELLED", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/purchase-orders/{id}/close": {
            parameters: [idParam],
            post: {
                tags: ["Purchase Orders"],
                summary: "Close a purchase order",
                description: "Requires ADMIN or STAFF. `RECEIVED → CLOSED`. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Closed purchase order",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/PurchaseOrder" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Purchase order not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/purchase-orders/{id}/cancel": {
            parameters: [idParam],
            post: {
                tags: ["Purchase Orders"],
                summary: "Cancel a purchase order",
                description: "Requires ADMIN or STAFF. Cancel while DRAFT / SENT / PARTIALLY_RECEIVED. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Cancelled purchase order",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/PurchaseOrder" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Purchase order not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/transfers": {
            get: {
                tags: ["Transfers"],
                summary: "List transfers",
                description: "Requires ADMIN or STAFF.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Transfers",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/Transfer" } })
                            }
                        }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            },
            post: {
                tags: ["Transfers"],
                summary: "Create a transfer",
                description: "Requires ADMIN or STAFF. Creates a PENDING transfer; from/to locations must differ.",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: { "application/json": { schema: { $ref: "#/components/schemas/TransferInput" } } }
                },
                responses: {
                    "201": {
                        description: "Created",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Transfer" }) } }
                    },
                    "400": { description: "Validation error or identical locations", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Location not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/transfers/{id}": {
            parameters: [idParam],
            get: {
                tags: ["Transfers"],
                summary: "Get a transfer",
                description: "Requires ADMIN or STAFF. Includes items with products and both locations.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Transfer",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Transfer" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Transfer not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/transfers/{id}/approve": {
            parameters: [idParam],
            post: {
                tags: ["Transfers"],
                summary: "Approve a transfer",
                description: "Requires ADMIN or STAFF. Availability check at the source location → APPROVED. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Approved transfer",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Transfer" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Transfer not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Insufficient stock at source or illegal transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/transfers/{id}/start": {
            parameters: [idParam],
            post: {
                tags: ["Transfers"],
                summary: "Start a transfer",
                description: "Requires ADMIN or STAFF. `APPROVED → IN_TRANSIT`. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "In-transit transfer",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Transfer" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Transfer not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/transfers/{id}/complete": {
            parameters: [idParam],
            post: {
                tags: ["Transfers"],
                summary: "Complete a transfer",
                description:
                    "Requires ADMIN or STAFF. Moves stock (source −, destination +, carrying the source cost basis) → COMPLETED. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Completed transfer",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Transfer" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Transfer not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/transfers/{id}/cancel": {
            parameters: [idParam],
            post: {
                tags: ["Transfers"],
                summary: "Cancel a transfer",
                description: "Requires ADMIN or STAFF. Cancel while PENDING / APPROVED. No body.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Cancelled transfer",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/Transfer" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "404": { description: "Transfer not found", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "409": { description: "Illegal state transition", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/reports/valuation": {
            get: {
                tags: ["Reports"],
                summary: "Stock valuation",
                description: "Requires ADMIN or STAFF. On-hand × weighted average cost, per product and in total.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Valuation report",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/ValuationReport" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/reports/cogs": {
            get: {
                tags: ["Reports"],
                summary: "Cost of goods sold",
                description: "Requires ADMIN or STAFF. Computed from SALE movements.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "COGS report",
                        content: { "application/json": { schema: ok({ $ref: "#/components/schemas/CogsReport" }) } }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        },
        "/reports/low-stock": {
            get: {
                tags: ["Reports"],
                summary: "Low stock",
                description: "Requires ADMIN or STAFF. Items at or below their reorder point, with computed `quantityAvailable`.",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Low-stock items",
                        content: {
                            "application/json": {
                                schema: ok({ type: "array", items: { $ref: "#/components/schemas/LowStockItem" } })
                            }
                        }
                    },
                    "401": { description: "Not authenticated", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
                    "403": { description: "Insufficient permissions", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
                }
            }
        }
    },
    components: {
        securitySchemes: {
            bearerAuth: {
                type: "http",
                scheme: "bearer",
                bearerFormat: "JWT",
                description: "JWT from register/login — `Authorization: Bearer <token>`"
            }
        },
        schemas: {
            Error: {
                type: "object",
                required: ["success", "message"],
                properties: {
                    success: { type: "boolean", enum: [false] },
                    message: { type: "string" }
                }
            },
            // ---- enums -----------------------------------------------------
            UserRole: { type: "string", enum: ["ADMIN", "STAFF", "CUSTOMER"] },
            OrderStatus: {
                type: "string",
                enum: ["PENDING", "PAID", "PICKING", "PACKED", "SHIPPED", "DELIVERED", "PARTIALLY_FULFILLED", "BACKORDERED", "CANCELLED"]
            },
            ReservationStatus: { type: "string", enum: ["ACTIVE", "CONSUMED", "RELEASED", "EXPIRED"] },
            PurchaseOrderStatus: { type: "string", enum: ["DRAFT", "SENT", "PARTIALLY_RECEIVED", "RECEIVED", "CLOSED", "CANCELLED"] },
            TransferStatus: { type: "string", enum: ["PENDING", "APPROVED", "IN_TRANSIT", "COMPLETED", "CANCELLED"] },
            LocationType: { type: "string", enum: ["WAREHOUSE", "RETAIL"] },
            MovementType: {
                type: "string",
                enum: ["PURCHASE_RECEIPT", "SALE", "RESERVATION_PLACED", "RESERVATION_RELEASED", "TRANSFER_OUT", "TRANSFER_IN", "RETURN_RESELLABLE", "RETURN_DAMAGED", "ADJUSTMENT"]
            },
            MovementReferenceType: { type: "string", enum: ["ORDER", "PURCHASE_ORDER", "TRANSFER", "ADJUSTMENT"] },
            ReturnCondition: { type: "string", enum: ["RESELLABLE", "DAMAGED"] },
            // ---- auth ------------------------------------------------------
            User: {
                type: "object",
                required: ["id", "email", "role", "isActive", "createdAt"],
                properties: {
                    id: uuid,
                    email: { type: "string", format: "email" },
                    role: { $ref: "#/components/schemas/UserRole" },
                    isActive: { type: "boolean" },
                    createdAt: dateTime
                },
                description: "Safe user — passwordHash is never exposed"
            },
            AuthResult: {
                type: "object",
                required: ["user", "token"],
                properties: {
                    user: { $ref: "#/components/schemas/User" },
                    token: { type: "string", description: "JWT, valid 7 days" }
                }
            },
            // ---- catalog ----------------------------------------------------
            ProductRef: {
                type: "object",
                required: ["id", "sku", "name"],
                properties: { id: uuid, sku: { type: "string" }, name: { type: "string" } }
            },
            LocationRef: {
                type: "object",
                required: ["id", "name", "type"],
                properties: {
                    id: uuid,
                    name: { type: "string" },
                    type: { $ref: "#/components/schemas/LocationType" }
                }
            },
            Product: {
                type: "object",
                required: ["id", "sku", "name", "price", "allowBackorder", "isActive", "createdAt", "updatedAt"],
                properties: {
                    id: uuid,
                    sku: { type: "string" },
                    name: { type: "string" },
                    description: { type: "string", nullable: true },
                    price: decimalString,
                    allowBackorder: { type: "boolean" },
                    isActive: { type: "boolean" },
                    createdAt: dateTime,
                    updatedAt: dateTime
                }
            },
            ProductInput: {
                type: "object",
                required: ["sku", "name", "price"],
                properties: {
                    sku: { type: "string", minLength: 1 },
                    name: { type: "string", minLength: 1 },
                    description: { type: "string", nullable: true },
                    price: { type: "number", minimum: 0, exclusiveMinimum: true, description: "Positive number; numeric strings are coerced" },
                    allowBackorder: { type: "boolean", default: false }
                }
            },
            Supplier: {
                type: "object",
                required: ["id", "name", "isActive", "createdAt"],
                properties: {
                    id: uuid,
                    name: { type: "string" },
                    contactEmail: { type: "string", format: "email", nullable: true },
                    contactPhone: { type: "string", nullable: true },
                    isActive: { type: "boolean" },
                    createdAt: dateTime
                }
            },
            SupplierInput: {
                type: "object",
                required: ["name"],
                properties: {
                    name: { type: "string", minLength: 1 },
                    contactEmail: { type: "string", format: "email", nullable: true },
                    contactPhone: { type: "string", nullable: true }
                }
            },
            Location: {
                type: "object",
                required: ["id", "name", "type", "priority", "isActive", "createdAt"],
                properties: {
                    id: uuid,
                    name: { type: "string" },
                    type: { $ref: "#/components/schemas/LocationType" },
                    priority: { type: "integer", minimum: 0 },
                    isActive: { type: "boolean" },
                    createdAt: dateTime
                }
            },
            LocationInput: {
                type: "object",
                required: ["name"],
                properties: {
                    name: { type: "string", minLength: 1 },
                    type: { $ref: "#/components/schemas/LocationType" },
                    priority: { type: "integer", minimum: 0, default: 0 }
                }
            },
            // ---- inventory --------------------------------------------------
            InventoryItem: {
                type: "object",
                required: [
                    "id", "productId", "locationId", "quantityOnHand", "quantityReserved",
                    "quantityAvailable", "averageUnitCost", "reorderPoint", "product", "location"
                ],
                properties: {
                    id: uuid,
                    productId: uuid,
                    locationId: uuid,
                    quantityOnHand: { type: "integer" },
                    quantityReserved: { type: "integer" },
                    quantityAvailable: { type: "integer", description: "Computed: onHand − reserved; never stored" },
                    averageUnitCost: decimalString,
                    reorderPoint: { type: "integer" },
                    product: { $ref: "#/components/schemas/ProductRef" },
                    location: { $ref: "#/components/schemas/LocationRef" },
                    createdAt: dateTime,
                    updatedAt: dateTime
                }
            },
            PerformerRef: {
                type: "object",
                required: ["id", "email", "role"],
                properties: {
                    id: uuid,
                    email: { type: "string", format: "email" },
                    role: { $ref: "#/components/schemas/UserRole" }
                }
            },
            StockMovement: {
                type: "object",
                required: ["id", "productId", "locationId", "type", "quantity", "product", "location", "createdAt"],
                properties: {
                    id: uuid,
                    productId: uuid,
                    locationId: uuid,
                    type: { $ref: "#/components/schemas/MovementType" },
                    quantity: { type: "integer", description: "Negative for stock decreases (SALE, TRANSFER_OUT, releases)" },
                    unitCost: { type: "string", nullable: true },
                    referenceId: { type: "string", format: "uuid", nullable: true },
                    referenceType: { $ref: "#/components/schemas/MovementReferenceType" },
                    reason: { type: "string", nullable: true },
                    performedById: { type: "string", format: "uuid", nullable: true },
                    performedBy: { $ref: "#/components/schemas/PerformerRef" },
                    product: { $ref: "#/components/schemas/ProductRef" },
                    location: { $ref: "#/components/schemas/LocationRef" },
                    createdAt: dateTime
                }
            },
            AdjustInput: {
                type: "object",
                required: ["productId", "locationId", "newCount"],
                properties: {
                    productId: uuid,
                    locationId: uuid,
                    newCount: { type: "integer", minimum: 0, description: "Force quantityOnHand to this physical count" },
                    reason: { type: "string", default: "cycle count" }
                }
            },
            ReturnInput: {
                type: "object",
                required: ["productId", "locationId", "quantity"],
                properties: {
                    productId: uuid,
                    locationId: uuid,
                    quantity: { type: "integer", minimum: 0, exclusiveMinimum: true },
                    condition: { $ref: "#/components/schemas/ReturnCondition" }
                }
            },
            // ---- orders ----------------------------------------------------
            OrderItem: {
                type: "object",
                required: ["id", "orderId", "productId", "quantity", "quantityFulfilled", "quantityBackordered", "unitPrice", "unitCost"],
                properties: {
                    id: uuid,
                    orderId: uuid,
                    productId: uuid,
                    quantity: { type: "integer" },
                    quantityFulfilled: { type: "integer" },
                    quantityBackordered: { type: "integer" },
                    unitPrice: decimalString,
                    unitCost: decimalString
                }
            },
            StockReservation: {
                type: "object",
                required: ["id", "orderId", "orderItemId", "productId", "locationId", "quantity", "status", "expiresAt"],
                properties: {
                    id: uuid,
                    orderId: uuid,
                    orderItemId: uuid,
                    productId: uuid,
                    locationId: uuid,
                    quantity: { type: "integer" },
                    status: { $ref: "#/components/schemas/ReservationStatus" },
                    expiresAt: dateTime,
                    createdAt: dateTime,
                    updatedAt: dateTime
                }
            },
            Order: {
                type: "object",
                required: ["id", "orderNumber", "customerId", "status", "items", "reservations", "createdAt", "updatedAt"],
                properties: {
                    id: uuid,
                    orderNumber: { type: "string", example: "ORD-20260818-JF48Y1" },
                    customerId: uuid,
                    status: { $ref: "#/components/schemas/OrderStatus" },
                    preferredLocationId: { type: "string", format: "uuid", nullable: true },
                    items: { type: "array", items: { $ref: "#/components/schemas/OrderItem" } },
                    reservations: { type: "array", items: { $ref: "#/components/schemas/StockReservation" } },
                    createdAt: dateTime,
                    updatedAt: dateTime
                }
            },
            OrderListRow: {
                type: "object",
                required: ["id", "orderNumber", "customerId", "status", "items", "createdAt", "updatedAt"],
                properties: {
                    id: uuid,
                    orderNumber: { type: "string" },
                    customerId: uuid,
                    status: { $ref: "#/components/schemas/OrderStatus" },
                    preferredLocationId: { type: "string", format: "uuid", nullable: true },
                    items: { type: "array", items: { $ref: "#/components/schemas/OrderItem" } },
                    createdAt: dateTime,
                    updatedAt: dateTime
                }
            },
            OrderItemInput: {
                type: "object",
                required: ["productId", "quantity"],
                properties: {
                    productId: uuid,
                    quantity: { type: "integer", minimum: 0, exclusiveMinimum: true }
                }
            },
            OrderInput: {
                type: "object",
                required: ["items"],
                properties: {
                    items: { type: "array", minItems: 1, items: { $ref: "#/components/schemas/OrderItemInput" } },
                    preferredLocationId: { type: "string", format: "uuid", nullable: true }
                }
            },
            // ---- purchase orders -------------------------------------------
            PurchaseOrderItem: {
                type: "object",
                required: ["id", "purchaseOrderId", "productId", "quantityOrdered", "quantityReceived", "unitCost"],
                properties: {
                    id: uuid,
                    purchaseOrderId: uuid,
                    productId: uuid,
                    quantityOrdered: { type: "integer" },
                    quantityReceived: { type: "integer" },
                    unitCost: decimalString
                }
            },
            PurchaseOrder: {
                type: "object",
                required: ["id", "poNumber", "supplierId", "locationId", "status", "items", "createdAt", "updatedAt"],
                properties: {
                    id: uuid,
                    poNumber: { type: "string", example: "PO-20260818-1A2B3C" },
                    supplierId: uuid,
                    locationId: uuid,
                    status: { $ref: "#/components/schemas/PurchaseOrderStatus" },
                    items: { type: "array", items: { $ref: "#/components/schemas/PurchaseOrderItem" } },
                    createdAt: dateTime,
                    updatedAt: dateTime
                }
            },
            PurchaseOrderItemInput: {
                type: "object",
                required: ["productId", "quantityOrdered", "unitCost"],
                properties: {
                    productId: uuid,
                    quantityOrdered: { type: "integer", minimum: 0, exclusiveMinimum: true },
                    unitCost: { type: "number", minimum: 0, exclusiveMinimum: true, description: "Positive number; numeric strings are coerced" }
                }
            },
            PurchaseOrderInput: {
                type: "object",
                required: ["supplierId", "locationId", "items"],
                properties: {
                    supplierId: uuid,
                    locationId: uuid,
                    items: { type: "array", minItems: 1, items: { $ref: "#/components/schemas/PurchaseOrderItemInput" } }
                }
            },
            ReceiveInput: {
                type: "object",
                required: ["items"],
                properties: {
                    items: {
                        type: "array",
                        minItems: 1,
                        items: {
                            type: "object",
                            required: ["id", "quantityReceived"],
                            properties: {
                                id: { type: "string", format: "uuid", description: "PO line item id" },
                                quantityReceived: { type: "integer", minimum: 0, exclusiveMinimum: true }
                            }
                        }
                    }
                }
            },
            // ---- transfers --------------------------------------------------
            TransferItem: {
                type: "object",
                required: ["id", "transferId", "productId", "quantity"],
                properties: {
                    id: uuid,
                    transferId: uuid,
                    productId: uuid,
                    quantity: { type: "integer" }
                }
            },
            Transfer: {
                type: "object",
                required: ["id", "fromLocationId", "toLocationId", "status", "items", "createdAt", "updatedAt"],
                properties: {
                    id: uuid,
                    fromLocationId: uuid,
                    toLocationId: uuid,
                    status: { $ref: "#/components/schemas/TransferStatus" },
                    items: { type: "array", items: { $ref: "#/components/schemas/TransferItem" } },
                    fromLocation: { $ref: "#/components/schemas/LocationRef" },
                    toLocation: { $ref: "#/components/schemas/LocationRef" },
                    createdAt: dateTime,
                    updatedAt: dateTime
                }
            },
            TransferItemInput: {
                type: "object",
                required: ["productId", "quantity"],
                properties: {
                    productId: uuid,
                    quantity: { type: "integer", minimum: 0, exclusiveMinimum: true }
                }
            },
            TransferInput: {
                type: "object",
                required: ["fromLocationId", "toLocationId", "items"],
                properties: {
                    fromLocationId: uuid,
                    toLocationId: uuid,
                    items: { type: "array", minItems: 1, items: { $ref: "#/components/schemas/TransferItemInput" } }
                }
            },
            // ---- reports ----------------------------------------------------
            ValuationPerProduct: {
                type: "object",
                required: ["productId", "sku", "name", "quantityOnHand", "value"],
                properties: {
                    productId: uuid,
                    sku: { type: "string" },
                    name: { type: "string" },
                    quantityOnHand: { type: "integer" },
                    value: decimalString
                }
            },
            ValuationReport: {
                type: "object",
                required: ["total", "perProduct"],
                properties: {
                    total: decimalString,
                    perProduct: { type: "array", items: { $ref: "#/components/schemas/ValuationPerProduct" } }
                }
            },
            CogsReport: {
                type: "object",
                required: ["total", "count"],
                properties: {
                    total: decimalString,
                    count: { type: "integer", description: "Number of SALE movements" }
                }
            },
            LowStockItem: {
                type: "object",
                required: ["id", "productId", "locationId", "quantityOnHand", "quantityReserved", "quantityAvailable", "reorderPoint", "product", "location"],
                properties: {
                    id: uuid,
                    productId: uuid,
                    locationId: uuid,
                    quantityOnHand: { type: "integer" },
                    quantityReserved: { type: "integer" },
                    quantityAvailable: { type: "integer" },
                    averageUnitCost: decimalString,
                    reorderPoint: { type: "integer" },
                    product: { $ref: "#/components/schemas/ProductRef" },
                    location: { $ref: "#/components/schemas/LocationRef" }
                }
            },
            // ---- health -----------------------------------------------------
            HealthPayload: {
                type: "object",
                required: ["status", "db", "uptime", "uptimeHuman", "timestamp"],
                properties: {
                    status: { type: "string", enum: ["ok", "degraded"] },
                    db: { type: "string", enum: ["connected", "unreachable"] },
                    uptime: { type: "number", description: "Process uptime in seconds" },
                    uptimeHuman: { type: "string", example: "1h 2m 3s" },
                    timestamp: dateTime
                }
            }
        }
    }
};

export default openapiSpec;
