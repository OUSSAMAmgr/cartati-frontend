import { NgModule, ModuleWithProviders, SkipSelf, Optional } from '@angular/core';
import { IssuerConfiguration } from './configuration';
import { HttpClient } from '@angular/common/http';


@NgModule({
  imports:      [],
  declarations: [],
  exports:      [],
  providers: []
})
export class IssuerApiModule {
    public static forRoot(configurationFactory: () => IssuerConfiguration): ModuleWithProviders<IssuerApiModule> {
        return {
            ngModule: IssuerApiModule,
            providers: [ { provide: IssuerConfiguration, useFactory: configurationFactory } ]
        };
    }

    constructor( @Optional() @SkipSelf() parentModule: IssuerApiModule,
                 @Optional() http: HttpClient) {
        if (parentModule) {
            throw new Error('IssuerApiModule is already loaded. Import in your base AppModule only.');
        }
        if (!http) {
            throw new Error('You need to import the HttpClientModule in your AppModule! \n' +
            'See also https://github.com/angular/angular/issues/20575');
        }
    }
}
