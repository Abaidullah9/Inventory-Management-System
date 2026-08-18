export class InsufficientStockError extends Error {
    constructor(
        public readonly productId: string,
        public readonly locationId: string,
        public readonly requested: number
    ) {
        super(
            `Insufficient stock for product ${productId} at location ${locationId}: requested ${requested}`
        );
        this.name = "InsufficientStockError";
    }
}

export class InventoryItemNotFoundError extends Error {
    constructor(
        public readonly productId: string,
        public readonly locationId: string
    ) {
        super(
            `No inventory record found for product ${productId} at location ${locationId}`
        );
        this.name = "InventoryItemNotFoundError";
    }
}

export class InvalidQuantityError extends Error {
    constructor(public readonly quantity: number) {
        super(`Quantity must be a positive integer, received ${quantity}`);
        this.name = "InvalidQuantityError";
    }
}

export class ReservationMismatchError extends Error {
    constructor(
        public readonly productId: string,
        public readonly locationId: string,
        public readonly requested: number
    ) {
        super(
            `Cannot release/consume ${requested} units for product ${productId} at location ${locationId}: reserved quantity is lower`
        );
        this.name = "ReservationMismatchError";
    }
}

export class EmailAlreadyRegisteredError extends Error {
    constructor(public readonly email: string) {
        super(`Email already registered: ${email}`);
        this.name = "EmailAlreadyRegisteredError";
    }
}

export class InvalidCredentialsError extends Error {
    constructor() {
        super("Invalid email or password");
        this.name = "InvalidCredentialsError";
    }
}

export class ValidationError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "ValidationError";
    }
}

export class ProductNotFoundError extends Error {
    constructor(public readonly productId: string) {
        super(`Product not found: ${productId}`);
        this.name = "ProductNotFoundError";
    }
}

export class NotFoundError extends Error {
    constructor(resource: string) {
        super(`${resource} not found`);
        this.name = "NotFoundError";
    }
}

export class UnauthorizedError extends Error {
    constructor() {
        super("Not authenticated");
        this.name = "UnauthorizedError";
    }
}

export class ForbiddenError extends Error {
    constructor() {
        super("Insufficient permissions");
        this.name = "ForbiddenError";
    }
}

export class InvalidStateError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "InvalidStateError";
    }
}
