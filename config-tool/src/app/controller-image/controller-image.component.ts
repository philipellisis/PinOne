import { AfterViewInit, Component, ElementRef, Input, ViewChild, SimpleChanges, OnChanges  } from '@angular/core';

interface XYCoordinates {
  XY1: { X: number; Y: number };
  XY2: { X: number; Y: number };
  id: string;
}

@Component({
  selector: 'app-controller-image',
  templateUrl: './controller-image.component.html',
  styleUrls: ['./controller-image.component.scss'],
})
export class ControllerImageComponent implements AfterViewInit, OnChanges {
  @ViewChild('myCanvas') canvasRef!: ElementRef<HTMLCanvasElement>;
  private ctx!: CanvasRenderingContext2D;
  private image = new Image();
  private controlStickCoordinates: XYCoordinates[] = [];
  private currentMatch: XYCoordinates | null = null;
  public cursorStyle = 'default';

  // Add this Input property
  @Input() highlightId: string | null = null;
  @Input() isPressed: boolean = false;

  ngOnChanges(changes: SimpleChanges): void {
    if ('highlightId' in changes || 'isPressed' in changes) {
      this.updateHighlightFromId();
    }
  }
  
  ngAfterViewInit(): void {
    this.ctx = this.canvasRef.nativeElement.getContext('2d')!;
    this.initializeCoordinates();
    this.loadImage();
  }

  private updateHighlightFromId(): void {
    if (this.highlightId) {
      const match = this.controlStickCoordinates.find(
        (area) => area.id === this.highlightId
      );
      if (match && this.currentMatch !== match) {
        this.currentMatch = match;
        this.drawImage();
      }
    } else {
      if (this.currentMatch !== null) {
        this.currentMatch = null;
        this.drawImage();
      }
    }
  }

  private loadImage(): void {
    this.image.src = 'assets/xbox_controller.png'; // Replace with your image path
    this.image.onload = () => {
      // Set currentMatch based on highlightId after the image loads
      this.drawImage();
      this.updateHighlightFromId();
    };
  }

  private drawImage(): void {
    this.ctx.clearRect(
      0,
      0,
      this.canvasRef.nativeElement.width,
      this.canvasRef.nativeElement.height
    );
    this.ctx.drawImage(this.image, 0, 0);
    if (this.currentMatch) {
      this.highlightArea(this.currentMatch);
    }
  }

  private initializeCoordinates(): void {
    // (Your existing coordinates initialization)
    this.controlStickCoordinates = [
      {
        XY1: { X: 173, Y: 131 },
        XY2: { X: 217, Y: 171 },
        id: 'cbLeftControl',
      },
      {
        XY1: { X: 460, Y: 253 },
        XY2: { X: 503, Y: 295 },
        id: 'cbRightControl',
      },
      {
        XY1: { X: 281, Y: 236 },
        XY2: { X: 306, Y: 263 },
        id: 'cbUp',
      },
      {
        XY1: { X: 279, Y: 298 },
        XY2: { X: 306, Y: 325 },
        id: 'cbDown',
      },
      {
        XY1: { X: 247, Y: 270 },
        XY2: { X: 273, Y: 294 },
        id: 'cbLeft',
      },
      {
        XY1: { X: 310, Y: 269 },
        XY2: { X: 337, Y: 295 },
        id: 'cbRight',
      },
      {
        XY1: { X: 512, Y: 143 },
        XY2: { X: 539, Y: 173 },
        id: 'cbX',
      },
      {
        XY1: { X: 564, Y: 93 },
        XY2: { X: 591, Y: 122 },
        id: 'cbY',
      },
      {
        XY1: { X: 563, Y: 191 },
        XY2: { X: 590, Y: 221 },
        id: 'cbA',
      },
      {
        XY1: { X: 613, Y: 145 },
        XY2: { X: 637, Y: 171 },
        id: 'cbB',
      },
      {
        XY1: { X: 427, Y: 150 },
        XY2: { X: 447, Y: 171 },
        id: 'cbStart',
      },
      {
        XY1: { X: 325, Y: 150 },
        XY2: { X: 347, Y: 171 },
        id: 'cbBack',
      },
      {
        XY1: { X: 362, Y: 55 },
        XY2: { X: 411, Y: 104 },
        id: 'cbXBox',
      },
      {
        XY1: { X: 110, Y: 4 },
        XY2: { X: 247, Y: 66 },
        id: 'cbLSh',
      },
      {
        XY1: { X: 529, Y: 4 },
        XY2: { X: 657, Y: 66 },
        id: 'cbRSh',
      },
    ];
  }

  onMouseMove(event: MouseEvent): void {
    const rect = this.canvasRef.nativeElement.getBoundingClientRect();

    // Calculate the scaling factors based on the canvas's displayed size
    const scaleX = this.canvasRef.nativeElement.width / rect.width;
    const scaleY = this.canvasRef.nativeElement.height / rect.height;

    // Adjust mouse coordinates to match the scaled image
    const mouseX = (event.clientX - rect.left) * scaleX;
    const mouseY = (event.clientY - rect.top) * scaleY;
    console.log('Mouse coordinates:', mouseX, mouseY);
    let foundMatch = false;

    for (const area of this.controlStickCoordinates) {
      if (
        mouseX >= area.XY1.X &&
        mouseX <= area.XY2.X &&
        mouseY >= area.XY1.Y &&
        mouseY <= area.XY2.Y
      ) {
        if (this.currentMatch !== area) {
          this.currentMatch = area;
          this.drawImage(); // Redraw to update the highlight
        }
        this.cursorStyle = 'pointer';
        foundMatch = true;
        break;
      }
    }

    if (!foundMatch) {
      if (this.currentMatch !== null) {
        this.currentMatch = null;
        this.drawImage(); // Redraw to remove the highlight
      }
      this.cursorStyle = 'default';
    }
  }

  onMouseLeave(): void {
    this.updateHighlightFromId();
    this.cursorStyle = 'default';
  }

  private highlightArea(area: XYCoordinates): void {
    const width = area.XY2.X - area.XY1.X;
    const height = area.XY2.Y - area.XY1.Y;

    // Use different colors for pressed vs hovered state
    if (this.isPressed) {
      // Red highlight for pressed state
      this.ctx.fillStyle = 'rgba(255, 0, 0, 0.4)'; // Red with 40% opacity
    } else {
      // Light blue highlight for hover state
      this.ctx.fillStyle = 'rgba(173, 216, 230, 0.5)'; // Light blue with 50% opacity
    }

    this.ctx.beginPath();
    this.ctx.ellipse(
      area.XY1.X + width / 2,
      area.XY1.Y + height / 2,
      width / 2,
      height / 2,
      0,
      0,
      2 * Math.PI
    );
    this.ctx.fill();

    // Draw the ellipse outline with matching color
    if (this.isPressed) {
      this.ctx.strokeStyle = 'rgba(255, 0, 0, 0.7)'; // Red outline for pressed
    } else {
      this.ctx.strokeStyle = 'rgba(173, 216, 230, 0.8)'; // Light blue outline for hover
    }
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
  }
}
