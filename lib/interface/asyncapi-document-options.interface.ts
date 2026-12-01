import { SwaggerDocumentOptions } from '@nestjs/swagger';

export interface AsyncApiDocumentOptions extends SwaggerDocumentOptions {
  /**
   * Document `@SubscribeMessage()`, `@MessagePattern()` and `@EventPattern()`
   * handlers that have no `@AsyncApi*` decorator, as `receive` operations.
   * The channel is the handler's event name or pattern; the payload is the
   * `@MessageBody()` / `@Payload()` parameter type.
   *
   * Methods with any `@AsyncApi*` decorator are never inferred.
   *
   * @default true
   */
  inferUndecoratedHandlers?: boolean;
}
