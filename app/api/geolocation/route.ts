export async function GET() {
  return Response.json({
    success: false,
    message:
      'Server IP geolocation is disabled to prevent fake datacenter/ISP locations. Use browser geolocation or manual place selection.',
  });
}
