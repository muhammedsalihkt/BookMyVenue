from rest_framework.pagination import PageNumberPagination

class StandardResultsSetPagination(PageNumberPagination):
    page_size = 12 # 12 is perfect for grids (divides evenly into 2, 3, or 4 columns)
    page_size_query_param = 'page_size'
    max_page_size = 50