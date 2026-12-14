import { NgModule, ModuleWithProviders, SkipSelf, Optional } from '@angular/core';
import { SwitchConfiguration } from './configuration';
import { HttpClient } from '@angular/common/http';


@NgModule({
  imports:      [],
  declarations: [],
  exports:      [],
  providers: []
})
export class SwitchApiModule {
    public static forRoot(configurationFactory: () => SwitchConfiguration): ModuleWithProviders<SwitchApiModule> {
        return {
            ngModule: SwitchApiModule,
            providers: [ { provide: SwitchConfiguration, useFactory: configurationFactory } ]
        };
    }

    constructor( @Optional() @SkipSelf() parentModule: SwitchApiModule,
                 @Optional() http: HttpClient) {
        if (parentModule) {
            throw new Error('SwitchApiModule is already loaded. Import in your base AppModule only.');
        }
        if (!http) {
            throw new Error('You need to import the HttpClientModule in your AppModule! \n' +
            'See also https://github.com/angular/angular/issues/20575');
        }
    }
}
