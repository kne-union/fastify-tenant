const hasShortenServices = target => Boolean(target?.services?.sign && target?.services?.decode);

const resolveShortenServices = fastify => {
  if (fastify.hasDecorator('shorten') && hasShortenServices(fastify.shorten)) {
    return fastify.shorten.services;
  }
  if (fastify.hasDecorator('tenant-shorten') && hasShortenServices(fastify['tenant-shorten'])) {
    return fastify['tenant-shorten'].services;
  }
  return null;
};

module.exports = { hasShortenServices, resolveShortenServices };
