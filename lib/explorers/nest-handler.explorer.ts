import { Type } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { SchemaObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { DECORATORS } from '../asyncapi.constants';
import { AsyncApiOperationOptionsRaw, RawAsyncApiMessage } from '../interface';
import { OperationObjectFactory } from '../services/operation-object.factory';

/**
 * Metadata keys written by @nestjs/websockets and @nestjs/microservices.
 * Both packages are optional, so the keys are resolved lazily with the
 * published literal values as a fallback.
 */
function loadConstant(modulePath: string, name: string, fallback: string) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require(modulePath)[name] ?? fallback;
  } catch {
    return fallback;
  }
}

const WS_MESSAGE_MAPPING_METADATA = loadConstant(
  '@nestjs/websockets/constants',
  'MESSAGE_MAPPING_METADATA',
  'websockets:message_mapping',
);
const WS_MESSAGE_METADATA = loadConstant(
  '@nestjs/websockets/constants',
  'MESSAGE_METADATA',
  'message',
);
const MS_PATTERN_METADATA = loadConstant(
  '@nestjs/microservices/constants',
  'PATTERN_METADATA',
  'microservices:pattern',
);

/** `WsParamtype.PAYLOAD` and `RpcParamtype.PAYLOAD` share this value. */
const PAYLOAD_PARAMTYPE = 3;

/** Without @MessageBody(), a gateway handler receives (client, data). */
const WS_DEFAULT_PAYLOAD_INDEX = 1;
/** Without @Payload(), a microservice handler receives (data, context). */
const MS_DEFAULT_PAYLOAD_INDEX = 0;

const operationObjectFactory = new OperationObjectFactory();

interface NestHandler {
  channels: string[];
  defaultPayloadIndex: number;
}

function hasExplicitAsyncApiMetadata(method: object): boolean {
  return [
    DECORATORS.AsyncApiOperation,
    DECORATORS.AsyncApiReceive,
    DECORATORS.AsyncApiSend,
  ].some((key) => Reflect.getMetadata(key, method));
}

function patternToChannel(pattern: unknown): string {
  return typeof pattern === 'string' ? pattern : JSON.stringify(pattern);
}

function findHandler(method: object): NestHandler | undefined {
  if (Reflect.getMetadata(WS_MESSAGE_MAPPING_METADATA, method)) {
    const message = Reflect.getMetadata(WS_MESSAGE_METADATA, method);
    if (message === undefined) {
      return undefined;
    }
    return {
      channels: [patternToChannel(message)],
      defaultPayloadIndex: WS_DEFAULT_PAYLOAD_INDEX,
    };
  }

  const patterns: unknown[] | undefined = Reflect.getMetadata(
    MS_PATTERN_METADATA,
    method,
  );
  if (patterns?.length) {
    return {
      channels: patterns.map(patternToChannel),
      defaultPayloadIndex: MS_DEFAULT_PAYLOAD_INDEX,
    };
  }

  return undefined;
}

/**
 * Index of the @MessageBody() / @Payload() parameter. Only a whole-body
 * parameter counts: `@Payload('id')` documents a property, not the message.
 * Without any parameter decorator, Nest passes the data at a fixed index.
 */
function findPayloadIndex(
  metatype: Type<unknown>,
  methodName: string,
  defaultIndex: number,
): number | undefined {
  const args: Record<string, { index: number; data?: unknown }> =
    Reflect.getMetadata(ROUTE_ARGS_METADATA, metatype, methodName) ?? {};

  const entries = Object.entries(args);
  if (entries.length === 0) {
    return defaultIndex;
  }

  const payload = entries.find(
    ([key, arg]) =>
      key.split(':')[0] === String(PAYLOAD_PARAMTYPE) && arg.data === undefined,
  );
  return payload?.[1].index;
}

function findPayloadType(
  prototype: object,
  metatype: Type<unknown>,
  methodName: string,
  defaultIndex: number,
): Function | undefined {
  const index = findPayloadIndex(metatype, methodName, defaultIndex);
  if (index === undefined) {
    return undefined;
  }
  const paramTypes: Function[] | undefined = Reflect.getMetadata(
    'design:paramtypes',
    prototype,
    methodName,
  );
  return paramTypes?.[index];
}

/**
 * Builds `receive` operations for @SubscribeMessage(), @MessagePattern() and
 * @EventPattern() handlers that carry no @AsyncApi* decorator, so that a new
 * handler cannot be missing from the document.
 */
export const exploreUndecoratedHandlerMetadata = (
  schemas: Record<string, SchemaObject>,
  instance: object,
  prototype: object,
  method: object,
  methodName: string,
) => {
  if (hasExplicitAsyncApiMetadata(method)) {
    return [];
  }

  const handler = findHandler(method);
  if (!handler) {
    return [];
  }

  const metatype = instance.constructor as Type<unknown>;
  const payloadType = findPayloadType(
    prototype,
    metatype,
    methodName,
    handler.defaultPayloadIndex,
  );

  const message: RawAsyncApiMessage = {
    name: `${metatype.name}_${methodName}`,
    ...(payloadType ? { payload: { type: payloadType } } : {}),
  };

  return handler.channels.map((channel) => {
    const option: AsyncApiOperationOptionsRaw = {
      channel,
      type: 'receive',
      message,
    };
    return {
      channel,
      receive: operationObjectFactory.create(option, schemas),
    };
  });
};
