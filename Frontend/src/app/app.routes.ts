import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { OidcSession } from './core/auth/oidc-session';
import { Session } from './core/auth/session';

const landing = () => (inject(Session).isLoggedIn() ? 'hub' : 'welcome');

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: landing,
  },
  {
    path: 'auctions',
    loadComponent: () => import('./features/auctions/auction-list').then((m) => m.AuctionList),
  },
  {
    path: 'auctions/new',
    canActivate: [authGuard],
    loadComponent: () => import('./features/auctions/create-auction').then((m) => m.CreateAuction),
  },
  {
    path: 'auctions/mine',
    canActivate: [authGuard],
    loadComponent: () => import('./features/auctions/my-auctions').then((m) => m.MyAuctions),
  },
  {
    path: 'auctions/:id',
    loadComponent: () => import('./features/auctions/auction-detail').then((m) => m.AuctionDetail),
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login').then((m) => m.Login),
  },
  {
    path: 'login/callback',
    redirectTo: () =>
      inject(Router).parseUrl(inject(OidcSession).takeReturnUrl() ?? `/${landing()}`),
  },
  {
    path: 'register',
    loadComponent: () => import('./features/auth/register').then((m) => m.Register),
  },
  {
    path: 'inventory',
    canActivate: [authGuard],
    loadComponent: () => import('./features/inventory/inventory').then((m) => m.Inventory),
  },
  {
    path: 'wallet',
    canActivate: [authGuard],
    loadComponent: () => import('./features/wallet/wallet').then((m) => m.Wallet),
  },
  {
    path: 'transfers',
    canActivate: [authGuard],
    loadComponent: () => import('./features/transfers/transfers').then((m) => m.Transfers),
  },
  {
    path: 'bank',
    canActivate: [authGuard],
    loadComponent: () => import('./features/bank/bank').then((m) => m.Bank),
  },
  {
    path: 'casino',
    canActivate: [authGuard],
    loadComponent: () => import('./features/casino/casino').then((m) => m.Casino),
  },
  {
    path: 'casino/roulette',
    canActivate: [authGuard],
    loadComponent: () => import('./features/casino/roulette').then((m) => m.Roulette),
  },
  {
    path: 'casino/blackjack',
    canActivate: [authGuard],
    loadComponent: () => import('./features/casino/blackjack').then((m) => m.Blackjack),
  },
  {
    path: 'pawnshop',
    canActivate: [authGuard],
    loadComponent: () => import('./features/pawnshop/pawnshop').then((m) => m.Pawnshop),
  },
  {
    path: 'warehouses',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/warehouses/warehouse-list').then((m) => m.WarehouseList),
  },
  {
    path: 'warehouses/mine',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/warehouses/warehouse-history').then((m) => m.WarehouseHistory),
  },
  {
    path: 'warehouses/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/warehouses/warehouse-detail').then((m) => m.WarehouseDetail),
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () => import('./features/profiles/own-profile').then((m) => m.OwnProfile),
  },
  {
    path: 'profiles/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./features/profiles/player-profile').then((m) => m.PlayerProfile),
  },
  {
    path: 'hub',
    canActivate: [authGuard],
    loadComponent: () => import('./features/hub/hub').then((m) => m.Hub),
  },
  {
    path: 'welcome',
    loadComponent: () => import('./features/welcome/welcome').then((m) => m.Welcome),
  },
  { path: '**', redirectTo: 'auctions' },
];
