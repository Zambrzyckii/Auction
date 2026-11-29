import { Pipe, PipeTransform } from '@angular/core';
import { fnv1a } from './card-print';

export const MONOGRAM_TONES = 8;

@Pipe({ name: 'monogramTone' })
export class MonogramTonePipe implements PipeTransform {
  transform(userId: string): number {
    return fnv1a(userId) % MONOGRAM_TONES;
  }
}
