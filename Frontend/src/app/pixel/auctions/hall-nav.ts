import { Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-hall-nav',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './hall-nav.html',
})
export class HallNav {
  readonly signedIn = input(false);
}
