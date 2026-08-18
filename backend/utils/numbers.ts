const randomSuffix = (length = 6): string =>
    Math.random().toString(36).slice(2, 2 + length).toUpperCase();

const dateStamp = (): string =>
    new Date().toISOString().slice(0, 10).replace(/-/g, "");

export const generateOrderNumber = (): string =>
    `ORD-${dateStamp()}-${randomSuffix()}`;

export const generatePONumber = (): string =>
    `PO-${dateStamp()}-${randomSuffix()}`;
