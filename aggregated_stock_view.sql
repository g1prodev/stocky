CREATE OR REPLACE VIEW aggregated_stock_view WITH (security_invoker = on) AS
SELECT 
  name, 
  composition, 
  SUM(stock_packets) AS total_packets,
  SUM(stock_loose) AS total_loose,
  SUM(stock_tabs) AS total_tabs
FROM 
  medicines
GROUP BY 
  name, composition;
