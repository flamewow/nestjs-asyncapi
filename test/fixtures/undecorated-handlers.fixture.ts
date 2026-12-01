import { Controller, Module } from '@nestjs/common';
import { EventPattern, MessagePattern, Payload } from '@nestjs/microservices';
import { ApiProperty } from '@nestjs/swagger';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { AsyncApiReceive, AsyncApiSend } from '#lib';

export class MoveRobotRequest {
  @ApiProperty()
  robotId: string;

  @ApiProperty()
  speed: number;
}

export class RobotStatusEvent {
  @ApiProperty()
  robotId: string;

  @ApiProperty()
  online: boolean;
}

export interface SubscribeRequest {
  topic: string;
}

/**
 * Handlers without any @AsyncApi* decorator. They must still be documented.
 */
@WebSocketGateway({ namespace: 'robots' })
export class RobotGateway {
  @SubscribeMessage('move_robot')
  move(
    @ConnectedSocket() _client: unknown,
    @MessageBody() _body: MoveRobotRequest,
  ) {
    // no-op
  }

  // Interface payload: design:paramtypes only sees `Object`.
  @SubscribeMessage('subscribe')
  subscribe(@MessageBody() _body: SubscribeRequest) {
    return { success: true };
  }

  // Explicit decorator wins: no extra inferred operation for this method.
  @SubscribeMessage('stop_robot')
  @AsyncApiSend({
    channel: 'robot/stopped',
    message: { payload: RobotStatusEvent },
  })
  stop(@MessageBody() _body: MoveRobotRequest) {
    // no-op
  }

  // Explicit operation on the same channel and action as the inferred
  // `subscribe` handler: both messages must end up in one operation.
  @AsyncApiReceive({
    channel: 'subscribe',
    message: { name: 'SubscribeAudit', payload: RobotStatusEvent },
  })
  auditSubscribe() {
    // no-op
  }

  // Not a handler: must not be documented.
  helper() {
    return 42;
  }
}

@Controller()
export class RobotEventsController {
  // No @Payload(): Nest passes the data as the first argument.
  @EventPattern('robot.status')
  onStatus(_event: RobotStatusEvent) {
    // no-op
  }

  // Object pattern and primitive payload.
  @MessagePattern({ cmd: 'ping' })
  ping(@Payload() _text: string) {
    return 'pong';
  }
}

@Module({
  controllers: [RobotEventsController],
  providers: [RobotGateway],
})
export class UndecoratedHandlersModule {}
