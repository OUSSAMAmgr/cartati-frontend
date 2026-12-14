import { NgModule, ModuleWithProviders, SkipSelf, Optional } from '@angular/core';
import { AcquirerConfiguration } from './configuration';
import { HttpClient } from '@angular/common/http';


@NgModule({
  imports:      [],
  declarations: [],
  exports:      [],
  providers: []
})
export class AcquirerApiModule {
    public static forRoot(configurationFactory: () => AcquirerConfiguration): ModuleWithProviders<AcquirerApiModule> {
        return {
            ngModule: AcquirerApiModule,
            providers: [ { provide: AcquirerConfiguration, useFactory: configurationFactory } ]
        };
    }

    constructor( @Optional() @SkipSelf() parentModule: AcquirerApiModule,
                 @Optional() http: HttpClient) {
        if (parentModule) {
            throw new Error('AcquirerApiModule is already loaded. Import in your base AppModule only.');
        }
        if (!http) {
            throw new Error('You need to import the HttpClientModule in your AppModule! \n' +
            'See also https://github.com/angular/angular/issues/20575');
        }
    }
}
