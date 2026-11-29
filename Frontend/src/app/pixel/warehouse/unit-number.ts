import { Pipe, PipeTransform } from '@angular/core';
import { fnv1a } from '../profiles/card-print';

@Pipe({ name: 'unitNumber' })
export class UnitNumberPipe implements PipeTransform {
  transform(id: string): string {
    return String((fnv1a(id) % 900) + 100);
  }
}
