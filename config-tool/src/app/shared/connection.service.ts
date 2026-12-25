import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { BoardConfiguration } from './board-configuration';

export enum MessageType {
  DEBUG = 0,
  OUTPUTS = 1,
  PLUNGER = 2,
  ACCEL = 3,
  CONFIG = 4,
  BUTTONS = 5,
  RESPONSE = 6,
  VERSION = 7,
  WIFI = 8,
  LED_TEST = 9,
}

// Board's Wi-Fi state, see WifiDof::WifiState in the firmware
export enum WifiState {
  DISABLED = 0,
  NO_SSID = 1,
  CONNECTING = 2,
  CONNECTED = 3,
  NETWORK_NOT_FOUND = 4,
  AUTH_FAILED = 5,
}

// Reply to ADMIN.WIFI_STATUS
export interface WifiStatus {
  state: WifiState;
  ip: string;          // '' when not connected
  rssi: number;        // dBm (negative), 0 when not connected
  // 0 = no ArtNet lately, 1 = receiving the configured universe,
  // 2 = receiving only other universes (the last one is otherUniverse)
  artnet: number;
  otherUniverse: number;
}

// Answer to the start of an addressable LED test
export interface LedTestStatus {
  result: number;      // LedTestResult
  maxLeds: number;     // per output
  outputs: number;     // bit mask of the outputs this board can use
}

export interface ComPortData {
  type: MessageType;
  message: string;
  outputs?: number[];
  buttons?: number[];
  version?: number[];
  plunger?: number;
  accel?: { x: number; y: number };
  accelActual?: { x: number; y: number };
  // Whether the board's "mounted on side" setting was in effect for `accel`.
  // Undefined on firmware that doesn't report it.
  accelMountedOnSide?: boolean;
  config?: BoardConfiguration;
  wifi?: WifiStatus;
  ledTest?: LedTestStatus;
}

export type Connection = {
  connected: boolean;
  comPort: string;
  ports: string[];
};

@Injectable({
  providedIn: 'root'
})

export class ConnectionService {
  // Simulation mode: the tool uses a simulated board, for people without a PinOne
  simulated = false;

  private connectedSubject = new BehaviorSubject<Connection>({connected: false, comPort: 'Auto', ports: []});
  isConnected$ = this.connectedSubject.asObservable();

  private comPortDataSubject = new BehaviorSubject<ComPortData | null>(null);
  comPortData$ = this.comPortDataSubject.asObservable();

  private configSubject = new BehaviorSubject<BoardConfiguration | null>(null);
  config$ = this.configSubject.asObservable();

  setConnectionState(isConnected: boolean, comPort: string, ports: string[]): void {
    this.connectedSubject.next({connected: isConnected, comPort: comPort, ports});
  }

  getConnectionState(): Connection {
    return this.connectedSubject.getValue();
  }

  updateComPortData(data: string): void {
    const parsedData = this.parseComPortData(data);
    //console.log('Parsed COM port data:', parsedData);
    this.comPortDataSubject.next(parsedData);
  }



  private parseComPortData(data: string): ComPortData {
    // Assuming the data is JSON format; adjust parsing logic as needed
    try {
      const parsed = data.split(',')
      const parsedData = this.parseComPortDataString(data.replace(parsed[0] + ",",""), this.getMessageType(parsed[0]));
      return parsedData
    } catch (error) {
      console.error('Failed to parse COM port data:', error);
      return { type: MessageType.DEBUG, message: 'Invalid data' }; // Handle or return default
    }
  }


  private parseComPortDataString(data: string, status: MessageType): ComPortData {
    const comPortData: ComPortData = {
      type: status,
      message: data,
    };
  
    switch (status) {
      case MessageType.OUTPUTS:
        try {
          comPortData.outputs = data.split(',').map((val) => parseInt(val, 10));
        } catch (error) {
          console.error('Failed to parse outputs:', error);
          comPortData.type = MessageType.DEBUG;
        }
        break;
  
      case MessageType.BUTTONS:
        try {
          comPortData.buttons = data.split(',').map((val) => parseInt(val, 10));
        } catch (error) {
          console.error('Failed to parse outputs:', error);
          comPortData.type = MessageType.DEBUG;
        }
        break;
  
      case MessageType.PLUNGER:
        try {
          comPortData.plunger = parseInt(data, 10);
        } catch (error) {
          console.error('Failed to parse outputs:', error);
          comPortData.type = MessageType.DEBUG;
        }
        break;
  
      case MessageType.ACCEL:
        try {
          const splitData = data.split(',');
          comPortData.accel = {
            x: parseFloat(splitData[0]),
            y: parseFloat(splitData[1]),
          };
          comPortData.accelActual = {
            x: parseInt(splitData[2], 10),
            y: parseInt(splitData[3], 10),
          };
          if (splitData.length > 4) {
            comPortData.accelMountedOnSide = parseInt(splitData[4], 10) === 1;
          }
        } catch (error) {
          console.error('Failed to parse outputs:', error);
          comPortData.type = MessageType.DEBUG;
        }
        break;
  
      case MessageType.CONFIG:
        try {
          comPortData.config = BoardConfiguration.stringToConfig(data);
          this.configSubject.next(comPortData.config); // Update the configSubject
        } catch (error) {
          console.error('Failed to parse outputs:', error);
          comPortData.type = MessageType.DEBUG;
          comPortData.message = 'Config Error';
        }
        break;
  
      case MessageType.VERSION:
        try {
          const versionParts = data.split('.').map((part) => parseInt(part, 10));
          comPortData.version = [versionParts[0] || 0, versionParts[1] || 0, versionParts[2] || 0];
        } catch (error) {
          console.error('Failed to parse outputs:', error);
          comPortData.type = MessageType.DEBUG;
        }
        break;

      case MessageType.WIFI: {
        // state, ip0-ip3, rssi (-dBm), artnet, otherUniverse
        const values = data.split(',').map((val) => parseInt(val, 10));
        if (values.length < 8 || values.slice(0, 8).some((v) => !Number.isFinite(v))) {
          comPortData.type = MessageType.DEBUG;
          break;
        }
        const state = values[0] as WifiState;
        comPortData.wifi = {
          state,
          ip: state === WifiState.CONNECTED ? values.slice(1, 5).join('.') : '',
          rssi: -values[5],
          artnet: values[6],
          otherUniverse: values[7],
        };
        break;
      }
  
      case MessageType.LED_TEST: {
        const values = data.split(',').map((val) => parseInt(val, 10));
        if (values.length < 3 || values.some((v) => !Number.isFinite(v))) {
          comPortData.type = MessageType.DEBUG;
          break;
        }
        comPortData.ledTest = { result: values[0], maxLeds: values[1], outputs: values[2] };
        break;
      }

      default:
        // Handle other cases or default action
        break;
    }
  
    return comPortData;
  }

  setConfig(newConfig: BoardConfiguration): void {
    this.configSubject.next(newConfig);
  }

  // Forgets the config, so one from the simulated board can't be saved to a real one
  clearConfig(): void {
    this.configSubject.next(null);
  }

  private getMessageType(identifier: string): MessageType {
    switch (identifier.toUpperCase()) {
      case 'DEBUG':
      case 'D':
        return MessageType.DEBUG;
      case 'OUTPUTS':
      case 'O':
        return MessageType.OUTPUTS;
      case 'PLUNGER':
      case 'P':
        return MessageType.PLUNGER;
      case 'ACCEL':
      case 'A':
        return MessageType.ACCEL;
      case 'CONFIG':
      case 'C':
        return MessageType.CONFIG;
      case 'BUTTONS':
      case 'B':
        return MessageType.BUTTONS;
      case 'VERSION':
      case 'V':
        return MessageType.VERSION;
      case 'RESPONSE':
      case 'R':
        return MessageType.RESPONSE;
      case 'W':
        return MessageType.WIFI;
      case 'L':
        return MessageType.LED_TEST;
      default:
        return MessageType.DEBUG; // Default fallback type
    }
  }

}
