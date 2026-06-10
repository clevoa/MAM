import {
  WebSocketGateway, WebSocketServer, SubscribeMessage,
  MessageBody, ConnectedSocket, OnGatewayConnection, OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

export enum SyncEvent {
  FILE_ADDED = 'FILE_ADDED',
  FILE_UPDATED = 'FILE_UPDATED',
  FILE_DELETED = 'FILE_DELETED',
  FOLDER_MOVED = 'FOLDER_MOVED',
}

@WebSocketGateway({ cors: { origin: '*' } })
export class SyncGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(SyncGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`[WS] Client conectado: ${client.id} | Total: ${this.server.sockets.sockets.size}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`[WS] Client desconectado: ${client.id}`);
  }

  @SubscribeMessage('JOIN_FOLDER')
  async handleJoinFolder(@MessageBody() folderId: string, @ConnectedSocket() client: Socket) {
    await client.join(`folder:${folderId}`);
    const room = this.server.sockets.adapter.rooms.get(`folder:${folderId}`);
    this.logger.log(`[WS] JOIN_FOLDER folder:${folderId} | clients na room: ${room?.size ?? 0}`);
    return { event: 'JOINED', folderId };
  }

  @SubscribeMessage('LEAVE_FOLDER')
  handleLeaveFolder(@MessageBody() folderId: string, @ConnectedSocket() client: Socket) {
    client.leave(`folder:${folderId}`);
    return { event: 'LEFT', folderId };
  }

  /** Notifica todos os clientes numa pasta sobre um evento de arquivo */
  notifyFolder(folderId: string, event: SyncEvent, payload: any) {
    const room = this.server.sockets.adapter.rooms.get(`folder:${folderId}`);
    const count = room?.size ?? 0;
    this.logger.log(`[WS] notifyFolder ${event} → folder:${folderId} | ${count} client(s) na room`);
    this.server.to(`folder:${folderId}`).emit(event, payload);
  }
}
