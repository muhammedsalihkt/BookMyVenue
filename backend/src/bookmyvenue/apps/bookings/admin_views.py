# your_app_name/admin_views.py
from django.db.models import Count
from django.db.models.functions import TruncDate
from django.utils import timezone
from datetime import timedelta
from .models import Booking

def dashboard_callback(request, context):
    # 1. Define the time range (last 7 days including today)
    today = timezone.now().date()
    seven_days_ago = today - timedelta(days=6) 
    
    # 2. Group by date and count
    # This translates to: SELECT DATE(created_at), COUNT(id) GROUP BY DATE(created_at)
    daily_counts = (
        Booking.objects
        .filter(
            created_at__date__gte=seven_days_ago,
            status__in=["CONFIRMED", "COMPLETED"],
        )
        .annotate(date=TruncDate('created_at'))
        .values('date')
        .annotate(count=Count('id'))
        .order_by('date')
    )
    
    # Convert the queryset into a fast-lookup dictionary
    # Result looks like: {datetime.date(2026, 7, 18): 5, datetime.date(2026, 7, 19): 12}
    counts_dict = {item['date']: item['count'] for item in daily_counts}
    
    # 3. Build the aligned arrays for Chart.js
    chart_labels = []
    chart_data = []
    total_recent = 0
    
    for i in range(7):
        current_date = seven_days_ago + timedelta(days=i)
        
        # Format the label, e.g., "Mon" or "Tue"
        chart_labels.append(current_date.strftime("%a"))
        
        # Get the count from our dict, default to 0 if no bookings that day
        daily_total = counts_dict.get(current_date, 0)
        chart_data.append(daily_total)
        total_recent += daily_total

    # 4. Inject into the template context
    context.update({
        "recent_bookings_count": total_recent,
        "chart_labels": chart_labels,
        "chart_data": chart_data,
    })
    
    return context