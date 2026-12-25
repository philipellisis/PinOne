import { BrowserModule } from '@angular/platform-browser';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClientModule, HttpClient } from '@angular/common/http';
import { CoreModule } from './core/core.module';
import { SharedModule } from './shared/shared.module';

import { AppRoutingModule } from './app-routing.module';

import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatListModule } from '@angular/material/list';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatDialogModule } from '@angular/material/dialog';
import { GenericDialogComponent } from './generic-dialog/generic-dialog.component';
import { MatIconModule } from '@angular/material/icon';
import { OutputControlComponent } from './output-control/output-control.component';
import { ConnectComponent } from './connect/connect.component';
import { OutputsComponent } from './outputs/outputs.component';
import {MatProgressSpinnerModule} from '@angular/material/progress-spinner';



// NG Translate
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateLoader } from '@ngx-translate/core';
import { TranslateHttpLoader } from '@ngx-translate/http-loader';

import { HomeModule } from './home/home.module';
import { DetailModule } from './detail/detail.module';

import { AppComponent } from './app.component';
import { MatSliderModule } from '@angular/material/slider';

import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { PlungerPositionComponent } from './plunger-position/plunger-position.component';
import { PlungerComponent } from './plunger/plunger.component';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { AccelerometerComponent } from './accelerometer/accelerometer.component';
import { AccelerometerPositionComponent } from './accelerometer-position/accelerometer-position.component';
import { InputsComponent } from './inputs/inputs.component';
import { InputControlComponent } from './input-control/input-control.component';
import { SteamConfigComponent } from './steam-config/steam-config.component';
import { ControllerImageComponent } from './controller-image/controller-image.component';
import {MatInputModule} from '@angular/material/input';
import {MatRadioModule} from '@angular/material/radio';
import { SettingsComponent } from './settings/settings.component';
import { LedStripsComponent } from './led-strips/led-strips.component';
import { DebugMessagesComponent } from './debug-messages/debug-messages.component';

// AoT requires an exported function for factories
const httpLoaderFactory = (http: HttpClient): TranslateHttpLoader => new TranslateHttpLoader(http, './assets/i18n/', '.json');

@NgModule({
  declarations: [AppComponent, AccelerometerComponent, AccelerometerPositionComponent, GenericDialogComponent, OutputControlComponent, OutputsComponent, PlungerPositionComponent, PlungerComponent, InputsComponent, InputControlComponent, SteamConfigComponent, ControllerImageComponent, SettingsComponent, LedStripsComponent],
  imports: [
    //components


    //modules
    BrowserModule,
    BrowserAnimationsModule,
    FormsModule,
    HttpClientModule,
    CoreModule,
    SharedModule,
    HomeModule,
    DetailModule,
    AppRoutingModule,
    TranslateModule.forRoot({
      loader: {
        provide: TranslateLoader,
        useFactory: httpLoaderFactory,
        deps: [HttpClient]
      }
    }),
    MatSidenavModule,
    MatToolbarModule,
    MatListModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    ConnectComponent,
    DebugMessagesComponent,
    MatDialogModule,
    MatIconModule,
    MatSliderModule,
    MatTabsModule,
    MatSlideToggleModule,
    MatCardModule,
    MatButtonToggleModule,
    MatTooltipModule,
    MatCheckboxModule,
    MatInputModule,
    MatRadioModule,
    MatProgressSpinnerModule
  ],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule { }
