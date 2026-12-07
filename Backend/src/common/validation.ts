import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';

function flatten(errors: ValidationError[], parent = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const error of errors) {
    const key = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints) out[key] = Object.values(error.constraints)[0];
    if (error.children?.length) Object.assign(out, flatten(error.children, key));
  }
  return out;
}

export const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: errors =>
    new BadRequestException({ message: 'Please check the highlighted fields.', fields: flatten(errors) }),
});
