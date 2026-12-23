// detail.component.ts
import { Component, OnInit } from '@angular/core';

// The `window` object is augmented with `electronAPI` via `preload.js`
declare const window: any;

@Component({
  selector: 'app-detail',
  templateUrl: './detail.component.html',
  styleUrls: ['./detail.component.scss']
})
export class DetailComponent implements OnInit {
  users: any[] = [];

  constructor() { }

  ngOnInit() {
    console.log('DetailComponent INIT');
  }

  async fetchUsers(): Promise<void> {
    if (window && window.electronAPI && window.electronAPI.getBoardSerialPorts) {
      try {
        // Calling the `fetchUsers` function exposed by `preload.js`
        const users = await window.electronAPI.fetchUsers();
        if (!users.error) {
          this.users = users;
          console.log('Fetched Users:', this.users);
        } else {
          console.error(users.error);
        }
      } catch (error) {
        console.error('Error fetching users:', error);
      }
    }
  }
}
