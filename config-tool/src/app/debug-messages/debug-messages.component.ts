import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { Subscription } from 'rxjs';
import { DebugMessage, DebugMessagesService } from '../shared/debug-messages.service';
import { ConnectionService, MessageType } from '../shared/connection.service';

@Component({
  selector: 'app-debug-messages',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatCardModule],
  templateUrl: './debug-messages.component.html',
  styleUrl: './debug-messages.component.scss'
})
export class DebugMessagesComponent implements OnInit, OnDestroy {
  messages: DebugMessage[] = [];
  isVisible = false;
  
  private messagesSubscription: Subscription | null = null;
  private visibilitySubscription: Subscription | null = null;
  private comPortDataSubscription: Subscription | null = null;

  constructor(
    private debugMessagesService: DebugMessagesService,
    private connectionService: ConnectionService
  ) {}

  ngOnInit(): void {
    this.messagesSubscription = this.debugMessagesService.messages$.subscribe(
      messages => this.messages = messages
    );

    this.visibilitySubscription = this.debugMessagesService.isVisible$.subscribe(
      isVisible => this.isVisible = isVisible
    );

    this.comPortDataSubscription = this.connectionService.comPortData$.subscribe(data => {
      if (data && data.type === MessageType.DEBUG) {
        this.debugMessagesService.addMessage(data.message);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.messagesSubscription) {
      this.messagesSubscription.unsubscribe();
    }
    if (this.visibilitySubscription) {
      this.visibilitySubscription.unsubscribe();
    }
    if (this.comPortDataSubscription) {
      this.comPortDataSubscription.unsubscribe();
    }
  }

  closeDebugWindow(): void {
    this.debugMessagesService.setVisibility(false);
  }

  clearMessages(): void {
    this.debugMessagesService.clearMessages();
  }

  formatTimestamp(timestamp: Date): string {
    return timestamp.toLocaleTimeString();
  }
}