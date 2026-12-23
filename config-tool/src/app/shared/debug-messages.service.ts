import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export interface DebugMessage {
  timestamp: Date;
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class DebugMessagesService {
  private messagesSubject = new BehaviorSubject<DebugMessage[]>([]);
  messages$ = this.messagesSubject.asObservable();

  private isVisibleSubject = new BehaviorSubject<boolean>(false);
  isVisible$ = this.isVisibleSubject.asObservable();

  private maxMessages = 100;

  addMessage(message: string): void {
    const currentMessages = this.messagesSubject.value;
    const newMessage: DebugMessage = {
      timestamp: new Date(),
      message: message
    };

    const updatedMessages = [newMessage, ...currentMessages].slice(0, this.maxMessages);
    this.messagesSubject.next(updatedMessages);
  }

  clearMessages(): void {
    this.messagesSubject.next([]);
  }

  toggleVisibility(): void {
    this.isVisibleSubject.next(!this.isVisibleSubject.value);
  }

  setVisibility(visible: boolean): void {
    this.isVisibleSubject.next(visible);
  }

  getVisibility(): boolean {
    return this.isVisibleSubject.value;
  }
}