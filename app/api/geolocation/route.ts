import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    success: false,
    message:
      'Server IP geolocation is disabled to prevent fake datacenter/ISP locations. Use browser geolocation or manual place selection.',
  });
}
