import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { FormsModule } from '@angular/forms';

export interface NameEditDialogData {
  title: string;
  currentName: string;
}

@Component({
  selector: 'app-name-edit-dialog',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    FormsModule
  ],
  templateUrl: './name-edit-dialog.component.html',
  styleUrl: './name-edit-dialog.component.scss'
})
export class NameEditDialogComponent {
  newName: string;

  constructor(
    public dialogRef: MatDialogRef<NameEditDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: NameEditDialogData
  ) {
    this.newName = data.currentName;
  }

  onCancel(): void {
    this.dialogRef.close();
  }

  onSave(): void {
    this.dialogRef.close(this.newName);
  }
}
