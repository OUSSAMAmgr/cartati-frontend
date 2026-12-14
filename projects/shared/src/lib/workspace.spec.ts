import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

// Vérifie l'outillage du workspace : Jest + jest-preset-angular, TestBed, composants standalone et signals.
@Component({
  selector: 'ct-probe',
  standalone: true,
  template: `@if (visible()) {<span>{{ label() }}</span>}`,
})
class ProbeComponent {
  readonly visible = signal(true);
  readonly label = signal('CARTATI');
}

describe('workspace', () => {
  it('renders_a_standalone_component_with_signals_and_control_flow', () => {
    const fixture = TestBed.createComponent(ProbeComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('CARTATI');

    fixture.componentInstance.visible.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('');
  });
});
