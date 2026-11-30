import { Module } from '@nestjs/common';
import { cloudinaryProvider } from './cloudinary.provider';
import { StorageService } from './storage.service';

@Module({
  providers: [cloudinaryProvider, StorageService],
  exports: [StorageService],
})
export class StorageModule {}
