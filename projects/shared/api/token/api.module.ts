import { NgModule, ModuleWithProviders, SkipSelf, Optional } from '@angular/core';
import { TokenConfiguration } from './configuration';
import { HttpClient } from '@angular/common/http';


@NgModule({
  imports:      [],
  declarations: [],
  exports:      [],
  providers: []
})
export class TokenApiModule {
    public static forRoot(configurationFactory: () => TokenConfiguration): ModuleWithProviders<TokenApiModule> {
        return {
            ngModule: TokenApiModule,
            providers: [ { provide: TokenConfiguration, useFactory: configurationFactory } ]
        };
    }

    constructor( @Optional() @SkipSelf() parentModule: TokenApiModule,
                 @Optional() http: HttpClient) {
        if (parentModule) {
            throw new Error('TokenApiModule is already loaded. Import in your base AppModule only.');
        }
        if (!http) {
            throw new Error('You need to import the HttpClientModule in your AppModule! \n' +
            'See also https://github.com/angular/angular/issues/20575');
        }
    }
}
