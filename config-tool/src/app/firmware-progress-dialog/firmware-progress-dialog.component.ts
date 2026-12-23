import { Component, Inject, OnDestroy } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CommonModule } from '@angular/common';
import { MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

declare const window: any;

@Component({
  selector: 'app-firmware-progress-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatProgressSpinnerModule],
  template: `
    <h1 mat-dialog-title>{{ data.title || 'Firmware Update' }}</h1>
    <div mat-dialog-content class="progress-content">
      <mat-spinner *ngIf="isInProgress" [diameter]="40"></mat-spinner>
      <div class="progress-log">
        <div *ngFor="let message of progressMessages" class="progress-message">
          {{ message }}
        </div>
      </div>
    </div>
    <div mat-dialog-actions>
      <button mat-button (click)="onClose()" [disabled]="isInProgress">Close</button>
    </div>
  `,
  styles: [`
    .progress-content {
      min-width: 500px;
      max-width: 700px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .progress-log {
      max-height: 400px;
      overflow-y: auto;
      background-color: #1e1e1e;
      color: #d4d4d4;
      padding: 12px;
      border-radius: 4px;
      font-family: 'Courier New', monospace;
      font-size: 12px;
      line-height: 1.4;
    }

    .progress-message {
      margin-bottom: 4px;
      word-wrap: break-word;
    }

    mat-spinner {
      margin: 0 auto;
    }
  `]
})
export class FirmwareProgressDialogComponent implements OnDestroy {
  progressMessages: string[] = [];
  isInProgress: boolean = true;
  private removeFirmwareProgressListener: (() => void) | null = null;

  constructor(
    public dialogRef: MatDialogRef<FirmwareProgressDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { title?: string }
  ) {
    // Set up listener for firmware progress events
    this.removeFirmwareProgressListener = window.electronAPI.onFirmwareProgress((event: any, message: string) => {
      this.progressMessages.push(message);

      // Auto-scroll to bottom
      setTimeout(() => {
        const logElement = document.querySelector('.progress-log');
        if (logElement) {
          logElement.scrollTop = logElement.scrollHeight;
        }
      }, 0);

      // Check if update is complete
      if (message.includes('completed successfully') || message.includes('Error:')) {
        this.isInProgress = false;
      }
    });
  }

  ngOnDestroy(): void {
    // Clean up the listener when dialog is closed
    if (this.removeFirmwareProgressListener) {
      this.removeFirmwareProgressListener();
    }
  }

  onClose(): void {
    this.dialogRef.close();
  }
}
