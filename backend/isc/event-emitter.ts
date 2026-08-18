import { EventEmitter } from "events";

/**
 * In-process domain event bus. Services emit events AFTER their $transaction
 * resolves (post-commit), so subscribers never see rolled-back state.
 */
export const eventBus = new EventEmitter();
eventBus.setMaxListeners(50);
