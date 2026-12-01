import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import {
  AsyncApiDocument,
  AsyncApiDocumentBuilder,
  AsyncApiDocumentOptions,
  AsyncApiModule,
} from '#lib';
import { UndecoratedHandlersModule } from '#test/fixtures/undecorated-handlers.fixture';

describe('Undecorated NestJS handlers', () => {
  let app: INestApplication;

  const createDocument = (options: AsyncApiDocumentOptions = {}) =>
    AsyncApiModule.createDocument(
      app,
      new AsyncApiDocumentBuilder().setTitle('Robots').setVersion('1').build(),
      options,
    );

  beforeAll(async () => {
    app = await NestFactory.create(
      UndecoratedHandlersModule,
      new ExpressAdapter(),
      { logger: false },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  describe('with default options', () => {
    let doc: AsyncApiDocument;

    beforeAll(() => {
      doc = createDocument();
    });

    it('documents a bare @SubscribeMessage with its @MessageBody class', () => {
      expect(doc.channels.moveRobot).toEqual({
        address: 'move_robot',
        messages: {
          RobotGateway_move: {
            $ref: '#/components/messages/RobotGateway_move',
          },
        },
      });
      expect(doc.operations.receiveMoveRobot).toEqual({
        action: 'receive',
        channel: { $ref: '#/channels/moveRobot' },
        messages: [{ $ref: '#/channels/moveRobot/messages/RobotGateway_move' }],
      });
      expect(doc.components.messages.RobotGateway_move).toEqual({
        name: 'RobotGateway_move',
        payload: { $ref: '#/components/schemas/MoveRobotRequest' },
      });
      expect(doc.components.schemas.MoveRobotRequest).toBeDefined();
    });

    it('documents an interface payload as a message without a payload', () => {
      expect(doc.operations.receiveSubscribe).toBeDefined();
      expect(doc.components.messages.RobotGateway_subscribe).toEqual({
        name: 'RobotGateway_subscribe',
      });
    });

    it('documents a bare @EventPattern using the first argument type', () => {
      expect(doc.channels.robotStatus.address).toBe('robot.status');
      expect(doc.operations.receiveRobotStatus.action).toBe('receive');
      expect(doc.components.messages.RobotEventsController_onStatus).toEqual({
        name: 'RobotEventsController_onStatus',
        payload: { $ref: '#/components/schemas/RobotStatusEvent' },
      });
    });

    it('documents a @MessagePattern with an object pattern and a primitive payload', () => {
      const channel = Object.values(doc.channels).find(
        (c) => c.address === '{"cmd":"ping"}',
      );
      expect(channel).toBeDefined();
      expect(doc.components.messages.RobotEventsController_ping).toEqual({
        name: 'RobotEventsController_ping',
        payload: { type: 'string' },
      });
    });

    it('keeps explicit @AsyncApi* metadata and adds no inferred operation', () => {
      expect(doc.operations.sendRobotStopped).toBeDefined();
      expect(doc.channels.stopRobot).toBeUndefined();
      expect(doc.operations.receiveStopRobot).toBeUndefined();
    });

    it('merges messages of operations with the same action and channel', () => {
      expect(doc.operations.receiveSubscribe.messages).toEqual(
        expect.arrayContaining([
          { $ref: '#/channels/subscribe/messages/RobotGateway_subscribe' },
          { $ref: '#/channels/subscribe/messages/SubscribeAudit' },
        ]),
      );
      expect(doc.operations.receiveSubscribe.messages).toHaveLength(2);
    });

    it('ignores methods that are not handlers', () => {
      const names = Object.keys(doc.components.messages);
      expect(names.some((n) => n.includes('helper'))).toBe(false);
    });
  });

  it('documents nothing inferred when inferUndecoratedHandlers is false', () => {
    const doc = createDocument({ inferUndecoratedHandlers: false });
    expect(Object.keys(doc.operations).sort()).toEqual([
      'receiveSubscribe',
      'sendRobotStopped',
    ]);
    expect(doc.operations.receiveSubscribe.messages).toEqual([
      { $ref: '#/channels/subscribe/messages/SubscribeAudit' },
    ]);
  });
});
