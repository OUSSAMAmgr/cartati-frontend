export * from './cryptograms.service';
import { CryptogramsService } from './cryptograms.service';
export * from './detokenization.service';
import { DetokenizationService } from './detokenization.service';
export * from './tokens.service';
import { TokensService } from './tokens.service';
export const APIS = [CryptogramsService, DetokenizationService, TokensService];
