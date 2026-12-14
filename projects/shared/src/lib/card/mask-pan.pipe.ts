import { Pipe, PipeTransform } from '@angular/core';
import { maskPan } from './card';

/** {{ card.maskedPan | maskPan }} → « •••• •••• •••• 1111 ». */
@Pipe({ name: 'maskPan', standalone: true })
export class MaskPanPipe implements PipeTransform {
  transform(pan: string | null | undefined): string {
    return maskPan(pan);
  }
}
