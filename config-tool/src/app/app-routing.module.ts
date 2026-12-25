import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { PageNotFoundComponent } from './shared/components';

import { HomeRoutingModule } from './home/home-routing.module';
import { DetailRoutingModule } from './detail/detail-routing.module';

import { PlungerComponent } from './plunger/plunger.component';
import { SettingsComponent } from './settings/settings.component';
import { OutputsComponent } from './outputs/outputs.component';
import { InputsComponent } from './inputs/inputs.component';
import { AccelerometerComponent } from './accelerometer/accelerometer.component';
import { SteamConfigComponent } from './steam-config/steam-config.component';
import { IrConfigComponent } from './ir-config/ir-config.component';
import { LedStripsComponent } from './led-strips/led-strips.component';

const routes: Routes = [
  { path: 'plunger', component: PlungerComponent },
  { path: 'settings', component: SettingsComponent },
  { path: 'outputs', component: OutputsComponent },
  { path: 'inputs', component: InputsComponent },
  { path: 'accelerometer', component: AccelerometerComponent },
  { path: 'steam', component: SteamConfigComponent},
  { path: 'ir', component: IrConfigComponent},
  { path: 'leds', component: LedStripsComponent },
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full'
  },
  {
    path: '**',
    component: PageNotFoundComponent
  }
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {}),
    HomeRoutingModule,
    DetailRoutingModule
  ],
  exports: [RouterModule]
})
export class AppRoutingModule { }
